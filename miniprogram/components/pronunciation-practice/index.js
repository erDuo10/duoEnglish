const cloudHelper = require('../../utils/cloudHelper.js');
// 引入麦克风权限管理工具
const micPermission = require('../../utils/microphonePermission.js');
// 引入SOE管理器
const soeManager = require('../../utils/soeManager.js');

Component({
  /**
   * 组件的属性列表
   */
  properties: {
    wordList: { // 单词列表
      type: Array,
      value: []
    },
    currentIndex: { // 当前单词索引
      type: Number,
      value: 0
    },
    totalWords: { // 总单词数
      type: Number,
      value: 0
    },
    soeAppId: { // SOE App ID
      type: String,
      value: '' // 从页面传入
    },
    scoreCoeff: { // 评分苛刻指数
      type: Number,
      value: 1.5 // 默认值
    }
  },

  /**
   * 组件的初始数据
   */
  data: {
    // --- 组件管理 ---
    componentId: null, // 组件唯一标识
    manager: null, // 组件专用的SOE管理器实例

    currentWord: {}, // 当前显示的单词对象
    // --- SOE 相关状态 ---
    isRecording: false,
    recordBtnText: '按住录音',
    soeResult: null,
    pronAccuracy: null,
    pronFluency: null,
    pronCompletion: null,
    suggestedScore: null,
    feedbackText: '',
    feedbackColorClass: '',
    // --- 按钮控制状态 ---
    showNextButton: false, // 是否显示"下一个"按钮
    showFinishButtons: false, // 是否显示"完成/重试"按钮
    // --- 其他 ---
    isLastWord: false, // 标记是否为最后一个单词
    // --- 新增：练习状态管理 ---
    practiceCompleted: false, // 整个练习是否已完成
    isDisabled: false, // 是否禁用交互
  },

  /**
   * 数据监听器
   */
  observers: {
    'currentIndex, wordList': function(currentIndex, wordList) {
      if (wordList && wordList.length > 0 && currentIndex >= 0 && currentIndex < wordList.length) {
        const isLast = currentIndex === wordList.length - 1;
        this.setData({
          currentWord: wordList[currentIndex],
          isLastWord: isLast,
          // 重置状态，准备新一轮练习
          soeResult: null,
          pronAccuracy: null,
          pronFluency: null,
          pronCompletion: null,
          suggestedScore: null,
          feedbackText: '', // 清空反馈文本
          feedbackColorClass: '', // 清空反馈样式
          showNextButton: false, // 隐藏 下一个 按钮
          showFinishButtons: false, // 隐藏 完成/重试 按钮
          isRecording: false,
          recordBtnText: '按住录音'
        });
        // 如果 SOE manager 存在且正在录音，则停止 (防止切换时还在录)
        if (this.data.manager && this.data.isRecording) {
            try {
                this.data.manager.stop();
            } catch(e) { console.error("Error stopping recording on observer change:", e); }
        }
      } else {
        // 清空单词显示
        this.setData({ currentWord: {} });
      }
    }
  },

  /**
   * 组件生命周期
   */
  lifetimes: {
    attached() {
      console.log("pronunciation-practice attached");

      // 生成组件唯一标识
      const componentId = `pronunciation-practice-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
      this.setData({ componentId });

      if (!this.properties.soeAppId) {
          console.error("SOE App ID is required but not provided.");
          wx.showToast({ title: '评测服务配置错误', icon: 'none' });
      } else {
         this.initSoePlugin();
      }
    },
    detached() {
      console.log("pronunciation-practice detached");

      // 使用SOE管理器清理组件资源
      if (this.data.componentId) {
        soeManager.cleanupComponent(this.data.componentId);
      }

      // 不再清除全局权限缓存，改为智能清除
      // micPermission.clearCache();
    }
  },

  /**
   * 页面生命周期 - 监听页面显示
   * 当用户从设置页面返回时，清除权限缓存以获取最新状态
   */
  pageLifetimes: {
    show() {
      console.log('pronunciation-practice page show - 智能清除权限缓存');
      // 页面显示时智能清除权限缓存，只在必要时清除
      micPermission.smartClearCache('app_resume');
    }
  },

  /**
   * 组件的方法列表
   */
  methods: {
    // --- 新增：供页面调用 ---
    getSoeComponentId() {
      return this.data.componentId;
    },

    getSoeAuthCallback() {
      return (callback) => {
        console.log("External component requesting authorization via getSoeAuthCallback...");
        cloudHelper.soeApi.getSoeToken()
          .then(res => {
            console.log("Got SOE token response for external component:", res);
            let credentials = res?.Credentials || res?.data?.Credentials || res?.result?.Credentials;
            if (credentials && credentials.TmpSecretId && credentials.TmpSecretKey && credentials.Token) {
              console.log("Authorization successful for external component.");
              callback({
                Token: credentials.Token,
                TmpSecretId: credentials.TmpSecretId,
                TmpSecretKey: credentials.TmpSecretKey
              });
            } else {
              throw new Error('获取凭证失败或格式错误 for external component');
            }
          })
          .catch(err => {
            console.error("获取 SOE Token 失败 for external component:", err);
            wx.showToast({ title: '授权失败', icon: 'none' });
            callback(new Error('获取授权失败 for external component'));
          });
      };
    },

    updateSoeManager(newManager) {
      if (newManager) {
        this.setData({ manager: newManager });
        // 重新设置监听器，因为 manager 是新的
        this.setupSoeListeners(newManager);
        console.log(`[${this.data.componentId}] SOE Manager updated from page.`);
      } else {
        // 如果传入 null，表示清理
        this.setData({ manager: null });
        console.log(`[${this.data.componentId}] SOE Manager cleared from page.`);
      }
    },

    // --- SOE 初始化与监听 ---
    async initSoePlugin() {
      if (this.data.manager) {
        console.log("SOE Manager already initialized for this component");
        return;
      }

      try {
        console.log(`[${this.data.componentId}] 开始初始化SOE插件`);

        const manager = await soeManager.createManager(
          this.data.componentId,
          (callback) => {
            console.log("Plugin requesting authorization...");
            cloudHelper.soeApi.getSoeToken()
              .then(res => {
                console.log("Got SOE token response:", res);
                let credentials = res?.Credentials || res?.data?.Credentials || res?.result?.Credentials;
                if (credentials && credentials.TmpSecretId && credentials.TmpSecretKey && credentials.Token) {
                  console.log("Authorization successful.");
                  callback({
                    Token: credentials.Token,
                    TmpSecretId: credentials.TmpSecretId,
                    TmpSecretKey: credentials.TmpSecretKey
                  });
                } else {
                  throw new Error('获取凭证失败或格式错误');
                }
              })
              .catch(err => {
                console.error("获取 SOE Token 失败:", err);
                wx.showToast({ title: '授权失败', icon: 'none' });
                callback(new Error('获取授权失败'));
              });
          }
        );

        if (!manager) throw new Error("Failed to get SOE recorder manager.");

        // 保存manager实例到组件数据
        this.setData({ manager });

        console.log(`[${this.data.componentId}] SOE Manager initialized.`);
        this.setupSoeListeners(manager);

      } catch (error) {
        console.error("Error initializing SOE plugin:", error);
        wx.showToast({ title: '评测插件初始化异常', icon: 'none' });
        // 可以在这里设置一个状态，禁用录音按钮
      }
    },

    setupSoeListeners(manager) {
      if (!manager) return;
      console.log("Setting up SOE listeners...");

      // 为事件添加组件过滤
      const componentId = this.data.componentId;

      manager.onSuccess((res) => {
        // 检查事件是否属于当前组件
        if (!this.isValidEvent(manager, res)) return;

        console.log('SOE onSuccess:', res);
        this.processSoeResult(res);
      });

      manager.onStop(() => {
        // 检查事件是否属于当前组件
        if (!this.isValidEvent(manager)) return;

        console.log('SOE onStop');
        // 确保 UI 状态正确
        if (this.data.isRecording) { // 只有在录音状态下停止才重置按钮文本
             this.setData({ isRecording: false, recordBtnText: '按住录音' });
        }
      });

      manager.onStart(() => {
        // 检查事件是否属于当前组件
        if (!this.isValidEvent(manager)) return;

        console.log('SOE onStart');
        this.setData({
          isRecording: true,
          recordBtnText: '录音中...',
          // 清空旧结果，准备新评测
          soeResult: null, pronAccuracy: null, pronFluency: null, pronCompletion: null,
          suggestedScore: null, feedbackText: '评测中...', feedbackColorClass: '',
          showNextButton: false, showFinishButtons: false // 隐藏按钮
        });
      });

      manager.onError((res) => {
        // 检查事件是否属于当前组件
        if (!this.isValidEvent(manager, res)) return;

        console.error('SOE onError:', res);

        // 增强错误处理
        this.handleSoeError(res);
      });

      console.log("SOE listeners set up.");
    },

    /**
     * 验证事件是否属于当前组件
     * @param {Object} manager SOE管理器实例
     * @param {Object} eventData 事件数据（可选）
     * @returns {boolean} 是否为有效事件
     */
    isValidEvent(manager, eventData = null) {
      // 检查manager是否已被销毁
      if (!manager || manager._destroyed) {
        console.log(`[${this.data.componentId}] 忽略已销毁manager的事件`);
        return false;
      }

      // 检查manager是否还活跃
      if (!manager._isActive) {
        console.log(`[${this.data.componentId}] 忽略非活跃manager的事件`);
        return false;
      }

      // 检查manager是否属于当前组件
      if (manager._componentId !== this.data.componentId) {
        console.log(`[${this.data.componentId}] 忽略其他组件的事件: ${manager._componentId}`);
        return false;
      }

      // 检查组件是否还存在
      if (!this.data.componentId) {
        console.log(`[${this.data.componentId}] 组件已销毁，忽略事件`);
        return false;
      }

      // 检查Session ID是否匹配（如果事件包含SessionId）
      // if (eventData && eventData.SessionId && manager._expectedSessionPrefix) {
      //   const eventSessionId = eventData.SessionId;
      //   const expectedPrefix = manager._expectedSessionPrefix;

      //   // 检查SessionId是否以期望的前缀开始
      //   if (!eventSessionId.startsWith(expectedPrefix.split('_')[0])) {
      //     console.log(`[${this.data.componentId}] 忽略不匹配的Session事件: ${eventSessionId}, 期望前缀: ${expectedPrefix}`);
      //     return false;
      //   }
      // }

      return true;
    },

    /**
     * 处理SOE错误的统一方法
     * @param {Object} res 错误响应
     */
    handleSoeError(res) {
      const isLast = this.data.isLastWord;
      const errorCode = res.Error?.Code || res.WxErrorCode || 'UNKNOWN_ERROR';
      const errorMessage = res.Error?.Message || res.ErrorMsg || '未知错误';

      console.error(`[${this.data.componentId}] SOE错误:`, {
        code: errorCode,
        message: errorMessage,
        seqId: res.SeqId,
        sessionId: res.SessionId
      });

      // 根据错误类型进行不同处理
      let userMessage = '评测失败，请重试';
      let shouldForceRebuild = false;

      switch (errorCode) {
        case 'InvalidParameter.InvalidParameter':
          userMessage = '参数错误，正在重新初始化...';
          shouldForceRebuild = true;
          break;
        case 'RequestError.wxRequestFail':
        case 'request:fail abort':
          userMessage = '网络中断，正在重新连接...';
          shouldForceRebuild = true;
          break;
        case 'AuthFailure.SignatureFailure':
          userMessage = '授权失败，正在重新授权...';
          shouldForceRebuild = true;
          break;
        default:
          userMessage = `评测失败: ${errorMessage}`;
          break;
      }

      // 更新UI状态
      this.setData({
        isRecording: false,
        recordBtnText: '按住录音',
        feedbackText: userMessage,
        feedbackColorClass: 'feedback-error',
        // 评测失败时，也显示 下一个 或 完成/重试 按钮
        showFinishButtons: isLast,
        showNextButton: !isLast,
      });

      // 显示用户提示
      wx.showToast({ title: userMessage, icon: 'none' });

      // 如果需要强制重建，执行重建操作
      if (shouldForceRebuild && this.data.componentId) {
        console.log(`[${this.data.componentId}] 强制重建SOE实例 due to error: ${errorCode}`);
        this.forceRebuildSoeManager();
      }

      // 触发错误事件
      this.triggerEvent('evaluated', {
        isCorrect: false,
        result: { error: res },
        index: this.properties.currentIndex
      });
    },

    /**
     * 强制重建SOE管理器
     */
    async forceRebuildSoeManager() {
      try {
        if (!this.data.componentId) return;

        console.log(`[${this.data.componentId}] 开始强制重建SOE管理器`);

        // 清空当前manager
        this.setData({ manager: null });

        // 使用SOE管理器强制重建
        const newManager = await soeManager.forceRebuildComponent(
          this.data.componentId,
          (callback) => {
            console.log("Plugin requesting authorization...");
            cloudHelper.soeApi.getSoeToken()
              .then(res => {
                console.log("Got SOE token response:", res);
                let credentials = res?.Credentials || res?.data?.Credentials || res?.result?.Credentials;
                if (credentials && credentials.TmpSecretId && credentials.TmpSecretKey && credentials.Token) {
                  console.log("Authorization successful.");
                  callback({
                    Token: credentials.Token,
                    TmpSecretId: credentials.TmpSecretId,
                    TmpSecretKey: credentials.TmpSecretKey
                  });
                } else {
                  throw new Error('获取凭证失败或格式错误');
                }
              })
              .catch(err => {
                console.error("获取 SOE Token 失败:", err);
                callback(new Error('获取授权失败'));
              });
          }
        );

        if (newManager) {
          // 保存新的manager实例
          this.setData({ manager: newManager });

          // 重新设置监听器
          this.setupSoeListeners(newManager);

          console.log(`[${this.data.componentId}] SOE管理器重建成功`);

          // 更新UI提示
          this.setData({
            feedbackText: '系统已重新初始化，请重试',
            feedbackColorClass: 'feedback-info'
          });
        } else {
          throw new Error('重建失败');
        }
      } catch (error) {
        console.error(`[${this.data.componentId}] 强制重建SOE管理器失败:`, error);
        this.setData({
          feedbackText: '系统重建失败，请刷新页面',
          feedbackColorClass: 'feedback-error'
        });
      }
    },

    // --- 处理 SOE 评测成功结果 ---
    processSoeResult(res) {
      if (!res) return;

      const score = res.SuggestedScore || 0;
      const accuracy = res.PronAccuracy || 0;
      const fluency = res.PronFluency || 0;
      const completion = res.PronCompletion || 0;
      const isLast = this.data.isLastWord;

      let text = '';
      let colorClass = '';
      let isCorrect = false;

      // 反馈逻辑 (与 review 类似)
      if (score >= 85) { text = '非常棒！'; colorClass = 'feedback-great'; isCorrect = true; }
      else if (score >= 70) { text = '不错！'; colorClass = 'feedback-good'; isCorrect = true; }
      else if (score >= 50) { text = '加油！'; colorClass = 'feedback-fair'; isCorrect = false; }
      else { text = '再试试！'; colorClass = 'feedback-poor'; isCorrect = false; }

      this.setData({
        soeResult: res,
        pronAccuracy: accuracy.toFixed(1),
        pronFluency: fluency.toFixed(1),
        pronCompletion: completion.toFixed(1),
        suggestedScore: score.toFixed(1),
        feedbackText: text,
        feedbackColorClass: colorClass,
        // 控制按钮显示:
        showFinishButtons: isLast, // 如果是最后一个单词，显示完成/重试按钮
        showNextButton: !isLast, // 如果不是最后一个单词，显示下一个按钮
        isRecording: false, // 确保评测成功后不在录音状态
        recordBtnText: '按住录音' // 确保按钮文本恢复
      });

      // 触发事件通知父页面
      this.triggerEvent('evaluated', {
        isCorrect: isCorrect,
        result: res,
        index: this.properties.currentIndex
      });
    },

    // --- 录音按钮事件 (集成权限管理) ---
    async startRecording(e) {
      // 检查是否已完成或禁用状态
      if (this.data.practiceCompleted || this.data.isDisabled) {
        console.log("Practice completed or disabled, recording not allowed");
        return;
      }

      // 检查基本条件
      if (!this.data.currentWord || !this.data.currentWord.word) {
          wx.showToast({ title: '请先加载单词', icon: 'none' });
          return;
      }
      if (!this.properties.soeAppId) {
          wx.showToast({ title: '评测配置错误', icon: 'none' });
          return;
      }
      if (this.data.isRecording) {
          console.log('Already recording, ignoring start request');
          return;
      }

      // *** 麦克风权限检查 ***
      // console.log('开始单词发音练习权限检查...'); // 这行日志可以保留或移到 checkBeforeRecording 内部（如果需要）
      try {
        // 仅使用 checkBeforeRecording 进行完整的权限检查和引导流程
        const hasPermission = await micPermission.checkBeforeRecording('单词发音练习');
        if (!hasPermission) {
          console.log('麦克风权限检查失败或用户未授权，无法开始录音');
          return; // 如果没有权限，则终止后续操作
        }
        // console.log('麦克风权限检查通过，准备开始录音'); // 这行日志也可以保留
      } catch (error) {
        // checkBeforeRecording 内部通常会处理自己的错误并显示 Toast，这里再次捕获以防万一
        console.error('权限检查过程发生意外错误:', error);
        wx.showToast({ title: '权限检查异常，请重试', icon: 'none' });
        return;
      }

      // 确保 SOE 插件已初始化
      if (!this.data.manager) {
        console.log('SOE manager not initialized, attempting to initialize...');
        await this.initSoePlugin();
        if (!this.data.manager) {
          wx.showToast({ title: '录音服务初始化失败', icon: 'none' });
          return;
        }
      }

      // 检查SOE实例是否需要重建
      try {
        const rebuiltManager = await soeManager.checkAndRebuildIfNeeded(
          this.data.componentId,
          (callback) => {
            cloudHelper.soeApi.getSoeToken()
            .then(res => {
                let credentials = res?.Credentials || res?.data?.Credentials || res?.result?.Credentials;
                if (credentials && credentials.TmpSecretId && credentials.TmpSecretKey && credentials.Token) {
                callback({
                    Token: credentials.Token,
                    TmpSecretId: credentials.TmpSecretId,
                    TmpSecretKey: credentials.TmpSecretKey
                });
                } else {
                throw new Error('获取凭证失败或格式错误');
                }
            })
            .catch(err => {
                console.error("重建时获取 SOE Token 失败:", err);
                callback(new Error('获取授权失败'));
            });
          }
        );

        if (rebuiltManager) {
          console.log(`[${this.data.componentId}] SOE实例已重建，更新manager引用`);
          this.setData({ manager: rebuiltManager });
          this.setupSoeListeners(rebuiltManager);
        }
      } catch (error) {
        console.error('检查SOE实例状态失败:', error);
        wx.showToast({ title: '录音服务检查失败，请重试', icon: 'none' });
        return;
      }

      console.log('开始 SOE 录音，单词:', this.data.currentWord.word);
      const params = {
        content: this.data.currentWord.word,
        evalMode: 0, // 0: 词模式
        scoreCoeff: this.properties.scoreCoeff,
        serverType: 0, // 0: 英文
        soeAppId: this.properties.soeAppId,
        // 可选参数，如：
        // storageMode: 0, // 0: 放弃存储
        // textMode: 0, // 0: 普通文本
        duration: 6000 // 最大录音时长 6秒
      };

      console.log("SOE 录音参数:", params);
      try {
          // 使用SOE管理器开始录音
          await soeManager.startRecording(this.data.componentId, this.data.manager, params);

          // 更新UI状态
          this.setData({
            isRecording: true,
            recordBtnText: '录音中...'
          });
      } catch (err) {
           console.error("启动 SOE 录音失败:", err);

           // 如果是重建相关错误，尝试强制重建
           if (err.message && err.message.includes('重建')) {
             console.log('检测到重建错误，尝试强制重建SOE实例');
             try {
               const newManager = await soeManager.forceRebuildComponent(
                 this.data.componentId,
                 (callback) => {
                   cloudHelper.soeApi.getSoeToken()
                   .then(res => {
                       let credentials = res?.Credentials || res?.data?.Credentials || res?.result?.Credentials;
                       if (credentials && credentials.TmpSecretId && credentials.TmpSecretKey && credentials.Token) {
                       callback({
                           Token: credentials.Token,
                           TmpSecretId: credentials.TmpSecretId,
                           TmpSecretKey: credentials.TmpSecretKey
                       });
                       } else {
                       throw new Error('获取凭证失败或格式错误');
                       }
                   })
                   .catch(err => {
                       console.error("强制重建时获取 SOE Token 失败:", err);
                       callback(new Error('获取授权失败'));
                   });
                 }
               );

               this.setData({ manager: newManager });
               this.setupSoeListeners(newManager);
               wx.showToast({ title: 'SOE实例已重建，请重新录音', icon: 'none' });
             } catch (rebuildError) {
               console.error('强制重建SOE实例失败:', rebuildError);
               wx.showToast({ title: '录音服务重建失败', icon: 'none' });
             }
           } else {
             wx.showToast({ title: err.message || '启动录音失败，请重试', icon: 'none' });
           }

           this.setData({ recordBtnText: '按住录音', isRecording: false });
      }
    },

    async stopRecording(e) {
      if (!this.data.manager || !this.data.isRecording) return;

      console.log('Attempting to stop SOE recording...');
      try {
          // 使用SOE管理器停止录音
          await soeManager.stopRecording(this.data.componentId);

          // 更新UI状态
          this.setData({
            isRecording: false,
            recordBtnText: '按住录音'
          });

          console.log('SOE recording stopped successfully');
      } catch(err) {
          console.error("Error stopping SOE recording:", err);
          // 即使停止出错，也尝试重置状态
          this.setData({ isRecording: false, recordBtnText: '按住录音' });
      }
    },

    // --- 事件触发方法 ---
    onAudioPlay() {
      if (this.data.currentWord && this.data.currentWord.audioUrl) {
        this.triggerEvent('audioplay', { audioUrl: this.data.currentWord.audioUrl });
      } else {
        wx.showToast({ title: '无音频信息', icon: 'none' });
      }
    },

    nextWord() {
      console.log("Practice component: nextWord triggered");
      this.triggerEvent('requestnext');
      // 状态重置由 observer 处理
    },

    completePractice() {
      console.log("Practice component: completePractice triggered");

      // 设置练习完成状态
      this.setData({
        practiceCompleted: true,
        isDisabled: true,
        showFinishButtons: false,
        showNextButton: false
      });

      this.triggerEvent('complete');
    },

    retryPractice() {
      console.log("Practice component: retryPractice triggered (meaning start over)");
      // 点击"重头开始"按钮，需要通知父页面重置索引
      this.triggerEvent('retry');
      // 同时在本组件内部重置按钮状态，以便可以立即开始录音
       this.setData({
          showFinishButtons: false,
          showNextButton: false,
          // 清空评测结果，避免混淆
          soeResult: null,
          pronAccuracy: null,
          pronFluency: null,
          pronCompletion: null,
          suggestedScore: null,
          feedbackText: '',
          feedbackColorClass: '',
          // 重置练习状态
          practiceCompleted: false,
          isDisabled: false
       });
    }
  }
})
