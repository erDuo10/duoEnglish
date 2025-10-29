/**
 * SOE插件管理器 - 完全隔离版本
 * 为每个组件创建独立的SOE插件实例，彻底避免Session冲突
 */

class SOEManager {
  constructor() {
    this.pluginInstances = new Map(); // 存储各组件的独立插件实例
    this.managerInstances = new Map(); // 存储各组件的manager实例
    this.componentStates = new Map(); // 存储各组件的状态
    this.sessionToComponent = new Map(); // Session ID到组件ID的映射
    this.globalRecordingState = {
      isRecording: false,
      currentComponent: null,
      recordingStartTime: 0
    };
    this.MIN_RECORDING_INTERVAL = 800; // 增加最小录音间隔
    this.MAX_CONCURRENT_COMPONENTS = 3; // 最大并发组件数
  }

  /**
   * 为组件创建独立的SOE插件实例
   * @param {string} componentId 组件唯一标识
   * @returns {Object} 独立的SOE插件实例
   */
  async createPluginInstance(componentId) {
    try {
      // 检查是否超过最大并发数
      if (this.pluginInstances.size >= this.MAX_CONCURRENT_COMPONENTS) {
        console.log(`[SOEManager] 达到最大并发数，清理最旧的实例`);
        this.cleanupOldestInstance();
      }

      // 创建独立的插件实例
      const plugin = requirePlugin("myPlugin");
      if (!plugin || !plugin.getSoeRecorderManager) {
        throw new Error("SOE插件加载失败或方法不存在");
      }

      // 存储插件实例
      this.pluginInstances.set(componentId, plugin);
      
      console.log(`[SOEManager] 为组件 ${componentId} 创建独立插件实例`);
      return plugin;
    } catch (error) {
      console.error(`[SOEManager] 创建插件实例失败:`, error);
      throw error;
    }
  }

  /**
   * 为组件创建专用的SOE管理器
   * @param {string} componentId 组件唯一标识
   * @param {Function} getAuthorizationCallback 获取授权的回调函数
   * @returns {Object} SOE管理器实例
   */
  async createManager(componentId, getAuthorizationCallback) {
    try {
      // 清理该组件的旧实例
      if (this.managerInstances.has(componentId)) {
        console.log(`[SOEManager] 清理组件 ${componentId} 的旧实例`);
        this.cleanupComponent(componentId);
      }

      // 获取或创建独立的插件实例
      let plugin = this.pluginInstances.get(componentId);
      if (!plugin) {
        plugin = await this.createPluginInstance(componentId);
      }

      // 创建独立的manager实例，增强事件隔离
      const manager = plugin.getSoeRecorderManager({
        getAuthorization: getAuthorizationCallback
      });

      // 为manager添加组件标识，用于事件过滤
      manager._componentId = componentId;
      manager._isActive = true;

      // 存储manager实例和状态
      this.managerInstances.set(componentId, manager);
      this.componentStates.set(componentId, {
        isActive: true,
        isRecording: false,
        lastUsed: Date.now(),
        errorCount: 0,
        currentSessionId: null, // 存储当前真实的Session ID
        sessionStartTime: null, // Session开始时间
        createdAt: Date.now(),
        manager: manager // 存储manager引用
      });
      
      // 设置SOE事件监听器，实现Session验证
      this.setupSessionValidation(componentId, manager);
      
      console.log(`[SOEManager] 为组件 ${componentId} 创建独立manager实例`);
      
      return manager;
    } catch (error) {
      console.error(`[SOEManager] 为组件 ${componentId} 创建manager失败:`, error);
      throw error;
    }
  }

  /**
   * 设置Session验证机制
   * @param {string} componentId 组件唯一标识
   * @param {Object} manager SOE管理器实例
   */
  setupSessionValidation(componentId, manager) {
    const componentState = this.componentStates.get(componentId);
    if (!componentState) return;

    // 监听录音开始事件，获取真实的Session ID
    manager.onStart((res) => {
      const sessionId = res.sessionId || res.SessionId;
      if (sessionId) {
        console.log(`[SOEManager] 组件 ${componentId} 获取到真实Session ID: ${sessionId}`);
        
        // 检查Session冲突
        if (this.sessionToComponent.has(sessionId)) {
          const conflictComponent = this.sessionToComponent.get(sessionId);
          if (conflictComponent !== componentId) {
            console.warn(`[SOEManager] 检测到Session冲突! Session ${sessionId} 已被组件 ${conflictComponent} 使用`);
            // 清理冲突的组件
            this.handleSessionConflict(conflictComponent, componentId, sessionId);
            return;
          }
        }
        
        // 更新Session映射和组件状态
        this.sessionToComponent.set(sessionId, componentId);
        componentState.currentSessionId = sessionId;
        componentState.sessionStartTime = Date.now();
        
        console.log(`[SOEManager] 组件 ${componentId} Session验证通过，开始录音`);
      } else {
        console.warn(`[SOEManager] 组件 ${componentId} 未获取到Session ID`);
      }
    });

    // 监听录音结束事件，清理Session映射
    manager.onStop((res) => {
      const sessionId = res.sessionId || res.SessionId || componentState.currentSessionId;
      if (sessionId) {
        console.log(`[SOEManager] 组件 ${componentId} 录音结束，清理Session: ${sessionId}`);
        this.cleanupSession(sessionId, componentId);
      }
    });

    // 监听录音成功事件，验证Session归属
    manager.onSuccess((res) => {
      const sessionId = res.sessionId || res.SessionId;
      if (sessionId && !this.validateSessionOwnership(sessionId, componentId)) {
        console.warn(`[SOEManager] 组件 ${componentId} 收到非法Session的成功事件: ${sessionId}`);
        return; // 忽略非法Session的事件
      }
      console.log(`[SOEManager] 组件 ${componentId} 录音成功，Session验证通过`);
    });

    // 监听录音错误事件，验证Session归属并处理错误
    manager.onError((res) => {
      const sessionId = res.sessionId || res.SessionId;
      if (sessionId && !this.validateSessionOwnership(sessionId, componentId)) {
        console.warn(`[SOEManager] 组件 ${componentId} 收到非法Session的错误事件: ${sessionId}`);
        return; // 忽略非法Session的事件
      }
      
      console.error(`[SOEManager] 组件 ${componentId} 录音错误，Session: ${sessionId}`, res);
      
      // 处理特定错误类型
      if (res.Error && res.Error.Code === 'InvalidParameter.InvalidParameter') {
        console.log(`[SOEManager] 检测到参数错误，准备重建组件 ${componentId} 的SOE实例`);
        componentState.errorCount = (componentState.errorCount || 0) + 1;
        
        // 如果错误次数过多，标记需要重建
        if (componentState.errorCount >= 2) {
          componentState.needsRebuild = true;
        }
      }
      
      // 清理Session
      if (sessionId) {
        this.cleanupSession(sessionId, componentId);
      }
    });
  }

  /**
   * 验证Session归属
   * @param {string} sessionId Session ID
   * @param {string} componentId 组件ID
   * @returns {boolean} 是否属于该组件
   */
  validateSessionOwnership(sessionId, componentId) {
    if (!sessionId) return false;
    
    const ownerComponent = this.sessionToComponent.get(sessionId);
    const isValid = ownerComponent === componentId;
    
    if (!isValid) {
      console.warn(`[SOEManager] Session归属验证失败: Session ${sessionId} 属于 ${ownerComponent}，但被 ${componentId} 使用`);
    }
    
    return isValid;
  }

  /**
   * 处理Session冲突
   * @param {string} conflictComponent 冲突的组件ID
   * @param {string} currentComponent 当前组件ID
   * @param {string} sessionId Session ID
   */
  async handleSessionConflict(conflictComponent, currentComponent, sessionId) {
    console.log(`[SOEManager] 处理Session冲突: ${sessionId} 在组件 ${conflictComponent} 和 ${currentComponent} 之间`);
    
    // 停止冲突组件的录音
    await this.stopRecording(conflictComponent);
    
    // 清理冲突组件的Session
    this.cleanupSession(sessionId, conflictComponent);
    
    // 标记冲突组件需要重建
    const conflictState = this.componentStates.get(conflictComponent);
    if (conflictState) {
      conflictState.needsRebuild = true;
      conflictState.errorCount = (conflictState.errorCount || 0) + 1;
    }
    
    console.log(`[SOEManager] Session冲突处理完成，${conflictComponent} 已被清理`);
  }

  /**
   * 清理Session映射
   * @param {string} sessionId Session ID
   * @param {string} componentId 组件ID
   */
  cleanupSession(sessionId, componentId) {
    if (this.sessionToComponent.get(sessionId) === componentId) {
      this.sessionToComponent.delete(sessionId);
      console.log(`[SOEManager] 清理Session映射: ${sessionId} -> ${componentId}`);
    }
    
    const componentState = this.componentStates.get(componentId);
    if (componentState && componentState.currentSessionId === sessionId) {
      componentState.currentSessionId = null;
      componentState.sessionStartTime = null;
      componentState.isRecording = false;
    }
  }

  /**
   * 检查是否可以开始录音
   * @param {string} componentId 组件唯一标识
   * @returns {boolean} 是否可以开始录音
   */
  canStartRecording(componentId) {
    const now = Date.now();
    const componentState = this.componentStates.get(componentId);
    
    // 检查组件状态
    if (!componentState || !componentState.isActive) {
      console.log(`[SOEManager] 组件 ${componentId} 状态无效`);
      return false;
    }

    // 检查最小录音间隔
    if (now - this.globalRecordingState.recordingStartTime < this.MIN_RECORDING_INTERVAL) {
      console.log(`[SOEManager] 录音间隔过短，需要等待 ${this.MIN_RECORDING_INTERVAL}ms`);
      return false;
    }
    
    // 检查组件错误计数
    if (componentState.errorCount >= 3) {
      console.log(`[SOEManager] 组件 ${componentId} 错误次数过多，暂时禁用`);
      return false;
    }
    
    return true;
  }

  /**
   * 开始录音
   * @param {string} componentId 组件唯一标识
   * @param {Object} manager SOE管理器实例
   * @param {Object} params 录音参数
   * @returns {Promise} 录音开始结果
   */
  async startRecording(componentId, manager, params) {
    try {
      // 检查组件是否需要重建
      const componentState = this.componentStates.get(componentId);
      if (componentState && componentState.needsRebuild) {
        console.log(`[SOEManager] 组件 ${componentId} 需要重建，跳过当前录音请求`);
        throw new Error('组件需要重建，请重新初始化后再试');
      }

      // 检查是否可以开始录音
      if (!this.canStartRecording(componentId)) {
        throw new Error('当前无法开始录音，请稍后重试');
      }

      // 停止其他组件的录音
      await this.stopOtherComponentsRecording(componentId);

      // 等待确保其他录音完全停止
      await new Promise(resolve => setTimeout(resolve, 300));

      // 更新全局录音状态
      this.globalRecordingState.isRecording = true;
      this.globalRecordingState.currentComponent = componentId;
      this.globalRecordingState.recordingStartTime = Date.now();
      
      // 更新组件状态
      if (componentState) {
        componentState.isRecording = true;
        componentState.lastUsed = Date.now();
      }
      
      console.log(`[SOEManager] 组件 ${componentId} 开始录音，参数:`, params);
      
      // 开始录音
      const result = manager.start(params);
      
      // 重置错误计数
      if (componentState) {
        componentState.errorCount = 0;
      }
      
      return result;
    } catch (error) {
      // 录音失败时重置状态
      this.resetGlobalRecordingState();
      
      const componentState = this.componentStates.get(componentId);
      if (componentState) {
        componentState.isRecording = false;
        componentState.errorCount = (componentState.errorCount || 0) + 1;
      }
      
      console.error(`[SOEManager] 组件 ${componentId} 开始录音失败:`, error);
      throw error;
    }
  }

  /**
   * 停止指定组件的录音
   * @param {string} componentId 组件唯一标识
   * @returns {Promise} 停止录音结果
   */
  async stopRecording(componentId) {
    try {
      const manager = this.managerInstances.get(componentId);
      const componentState = this.componentStates.get(componentId);
      
      if (manager && componentState && componentState.isRecording) {
        console.log(`[SOEManager] 停止组件 ${componentId} 的录音`);
        
        try {
          manager.stop();
        } catch (e) {
          console.warn(`[SOEManager] 停止录音时出现警告:`, e);
        }
        
        // 更新组件状态
        componentState.isRecording = false;
        
        // 如果是当前全局录音组件，重置全局状态
        if (this.globalRecordingState.currentComponent === componentId) {
          this.resetGlobalRecordingState();
        }
        
        return true;
      } else {
        console.log(`[SOEManager] 组件 ${componentId} 不在录音状态，无需停止`);
        return false;
      }
    } catch (error) {
      console.error(`[SOEManager] 停止组件 ${componentId} 录音失败:`, error);
      throw error;
    }
  }

  /**
   * 停止其他组件的录音
   * @param {string} excludeComponentId 排除的组件ID
   */
  async stopOtherComponentsRecording(excludeComponentId) {
    const stopPromises = [];
    
    for (const [componentId, componentState] of this.componentStates.entries()) {
      if (componentId !== excludeComponentId && componentState.isRecording) {
        console.log(`[SOEManager] 停止其他组件 ${componentId} 的录音`);
        stopPromises.push(this.stopRecording(componentId));
      }
    }
    
    if (stopPromises.length > 0) {
      await Promise.allSettled(stopPromises);
    }
  }

  /**
   * 重置全局录音状态
   */
  resetGlobalRecordingState() {
    this.globalRecordingState.isRecording = false;
    this.globalRecordingState.currentComponent = null;
    this.globalRecordingState.recordingStartTime = 0;
  }

  /**
   * 清理指定组件的所有资源
   * @param {string} componentId 组件唯一标识
   */
  cleanupComponent(componentId) {
    try {
      // 停止录音
      this.stopRecording(componentId);
      
      // 清理Session映射
      const componentState = this.componentStates.get(componentId);
      if (componentState && componentState.currentSessionId) {
        this.cleanupSession(componentState.currentSessionId, componentId);
      }
      
      // 获取并失效manager实例
      const manager = this.managerInstances.get(componentId);
      if (manager) {
        // 立即标记manager为非活跃状态，防止新的事件处理
        manager._isActive = false;
        manager._componentId = null;
        
        // 增强的事件监听器清理
        try {
          // 标准的off方法
          if (typeof manager.offSuccess === 'function') manager.offSuccess();
          if (typeof manager.offError === 'function') manager.offError();
          if (typeof manager.offStart === 'function') manager.offStart();
          if (typeof manager.offStop === 'function') manager.offStop();
          
          // 清空内部事件对象
          if (manager._events && typeof manager._events === 'object') {
            manager._events = {};
          }
          
          // 清空监听器数组
          if (manager.listeners && typeof manager.listeners === 'object') {
            Object.keys(manager.listeners).forEach(eventName => {
              if (Array.isArray(manager.listeners[eventName])) {
                manager.listeners[eventName] = [];
              }
            });
          }
          
          // 调用销毁方法
          if (typeof manager.destroy === 'function') {
            manager.destroy();
          } else if (typeof manager.cleanup === 'function') {
            manager.cleanup();
          }
          
          // 设置销毁标记
          manager._destroyed = true;
          
        } catch (e) {
          console.warn(`[SOEManager] 清理manager事件监听器时出现警告:`, e);
        }
        
        this.managerInstances.delete(componentId);
        console.log(`[SOEManager] 清理组件 ${componentId} 的manager实例`);
      }
      
      // 清理插件实例
      if (this.pluginInstances.has(componentId)) {
        const plugin = this.pluginInstances.get(componentId);
        
        try {
          if (plugin && typeof plugin.cleanup === 'function') {
            plugin.cleanup();
          }
        } catch (e) {
          console.warn(`[SOEManager] 清理plugin实例时出现警告:`, e);
        }
        
        this.pluginInstances.delete(componentId);
        console.log(`[SOEManager] 清理组件 ${componentId} 的插件实例`);
      }
      
      // 清理组件状态
      this.componentStates.delete(componentId);
      
    } catch (error) {
      console.error(`[SOEManager] 清理组件 ${componentId} 失败:`, error);
    }
  }

  /**
   * 清理最旧的实例
   */
  cleanupOldestInstance() {
    let oldestComponentId = null;
    let oldestTime = Date.now();
    
    for (const [componentId, state] of this.componentStates.entries()) {
      if (state.createdAt < oldestTime && !state.isRecording) {
        oldestTime = state.createdAt;
        oldestComponentId = componentId;
      }
    }
    
    if (oldestComponentId) {
      console.log(`[SOEManager] 清理最旧的组件实例: ${oldestComponentId}`);
      this.cleanupComponent(oldestComponentId);
    }
  }

  /**
   * 重置组件的错误状态
   * @param {string} componentId 组件唯一标识
   */
  resetComponentErrors(componentId) {
    const componentState = this.componentStates.get(componentId);
    if (componentState) {
      componentState.errorCount = 0;
      console.log(`[SOEManager] 重置组件 ${componentId} 的错误状态`);
    }
  }

  /**
   * 检查组件是否需要重建，如果需要则自动重建
   * @param {string} componentId 组件唯一标识
   * @param {Function} getAuthorizationCallback 获取授权的回调函数
   * @returns {Promise<Object|null>} 重建后的manager实例，如果不需要重建则返回null
   */
  async checkAndRebuildIfNeeded(componentId, getAuthorizationCallback) {
    const componentState = this.componentStates.get(componentId);
    
    if (!componentState) {
      console.log(`[SOEManager] 组件 ${componentId} 状态不存在，需要重新创建`);
      return await this.createManager(componentId, getAuthorizationCallback);
    }
    
    if (componentState.needsRebuild) {
      console.log(`[SOEManager] 组件 ${componentId} 标记为需要重建，开始自动重建`);
      return await this.forceRebuildComponent(componentId, getAuthorizationCallback);
    }
    
    // 检查Session是否过期（超过5分钟）
    if (componentState.currentSessionId && componentState.sessionStartTime) {
      const sessionAge = Date.now() - componentState.sessionStartTime;
      if (sessionAge > 5 * 60 * 1000) { // 5分钟
        console.log(`[SOEManager] 组件 ${componentId} Session已过期，需要重建`);
        return await this.forceRebuildComponent(componentId, getAuthorizationCallback);
      }
    }
    
    return null; // 不需要重建
  }

  /**
   * 强制重建组件的SOE实例
   * @param {string} componentId 组件唯一标识
   * @param {Function} getAuthorizationCallback 获取授权的回调函数
   */
  async forceRebuildComponent(componentId, getAuthorizationCallback) {
    console.log(`[SOEManager] 强制重建组件 ${componentId} 的SOE实例`);
    
    // 完全清理旧实例
    this.cleanupComponent(componentId);
    
    // 增加延迟时间，确保旧的事件监听器完全清理
    await new Promise(resolve => setTimeout(resolve, 800));
    
    // 重新创建实例
    return await this.createManager(componentId, getAuthorizationCallback);
  }

  /**
   * 获取当前录音状态
   * @returns {Object} 录音状态信息
   */
  getRecordingStatus() {
    return {
      globalRecordingState: { ...this.globalRecordingState },
      totalComponents: this.componentStates.size,
      totalPlugins: this.pluginInstances.size,
      totalManagers: this.managerInstances.size,
      totalSessions: this.sessionToComponent.size,
      componentStates: Object.fromEntries(this.componentStates),
      sessionMappings: Object.fromEntries(this.sessionToComponent)
    };
  }

  /**
   * 检查指定组件是否正在录音
   * @param {string} componentId 组件唯一标识
   * @returns {boolean} 是否正在录音
   */
  isComponentRecording(componentId) {
    const componentState = this.componentStates.get(componentId);
    return componentState ? componentState.isRecording : false;
  }

  /**
   * 清理所有过期的组件
   */
  cleanupExpiredComponents() {
    const now = Date.now();
    const EXPIRE_TIME = 10 * 60 * 1000; // 10分钟过期
    
    for (const [componentId, state] of this.componentStates.entries()) {
      if (now - state.lastUsed > EXPIRE_TIME && !state.isRecording) {
        console.log(`[SOEManager] 清理过期组件: ${componentId}`);
        this.cleanupComponent(componentId);
      }
    }
  }
}

// 创建并导出单例实例
const soeManager = new SOEManager();

// 定期清理过期组件
setInterval(() => {
  soeManager.cleanupExpiredComponents();
}, 2 * 60 * 1000); // 每2分钟检查一次

module.exports = soeManager;