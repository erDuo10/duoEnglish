// components/pronunciation-review/index.js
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
    wordList: {
      type: Array,
      value: []
    },
    currentIndex: {
      type: Number,
      value: 0
    },
    totalWords: {
      type: Number,
      value: 0,
      observer: function(newVal) {
        if (this.properties.wordList && newVal !== this.properties.wordList.length) {
          this.setData({ totalWords: this.properties.wordList.length });
        }
      }
    },
    soeAppId: {
      type: String,
      value: 'soe_1009662'
    },
    scoreCoeff: {
      type: Number,
      value: 1.5
    },
    isWordListLoading: {
        type: Boolean,
        value: false,
    }
  },

  /**
   * 组件的初始数据
   */
  data: {
    // --- 组件管理 ---
    componentId: null, // 组件唯一标识
    manager: null, // 组件专用的SOE管理器实例
    
    currentWord: {},
    isRecording: false, 
    soeResult: null, 
    pronAccuracy: null, 
    pronFluency: null, 
    pronCompletion: null, 
    suggestedScore: null, 
    feedbackText: '', 
    feedbackColorClass: '', 
    wordsResult: [], 
    recordBtnText: '按住录音', 
    isLastWordCorrect: false,
    reviewCompleted: false,
    isDisabled: false,
  },

  /**
   * 数据监听器
   */
  observers: {
    'wordList, currentIndex': function(wordList, currentIndex) {
      if (wordList && wordList.length > 0 && currentIndex >= 0 && currentIndex < wordList.length) {
        this.setData({
          currentWord: wordList[currentIndex],
          totalWords: wordList.length,
          soeResult: null,
          pronAccuracy: null,
          pronFluency: null,
          pronCompletion: null,
          suggestedScore: null,
          feedbackText: '',
          feedbackColorClass: '',
          wordsResult: [],
          isLastWordCorrect: false 
        });
      } else {
          this.setData({ 
            currentWord: {}, 
            totalWords: 0,
            soeResult: null,
            pronAccuracy: null,
            pronFluency: null,
            pronCompletion: null,
            suggestedScore: null,
            feedbackText: '',
            feedbackColorClass: '',
            wordsResult: [],
            isLastWordCorrect: false 
          });
      }
    }
  },

  /**
   * 组件生命周期 (集成权限管理)
   */
  lifetimes: {
    attached() {
      console.log("pronunciation-review attached");
      
      // 生成组件唯一标识
      const componentId = `pronunciation-review-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
      this.setData({ componentId });
      
      this.initSoePlugin();
    },
    detached() {
      console.log("pronunciation-review detached");
      
      // 使用SOE管理器清理组件资源
      if (this.data.componentId) {
        soeManager.cleanupComponent(this.data.componentId);
      }
      
      // 不再清除全局权限缓存
      // micPermission.clearCache();
    }
  },

  /**
   * 页面生命周期 - 监听页面显示
   * 当用户从设置页面返回时，清除权限缓存以获取最新状态
   */
  pageLifetimes: {
    show() {
      console.log('pronunciation-review page show - 智能清除权限缓存');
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
        console.log("External component (review) requesting authorization via getSoeAuthCallback...");
        cloudHelper.soeApi.getSoeToken()
          .then(res => {
            console.log("Got SOE token response for external component (review):", res);
            let credentials = null;
            if (res && res.Credentials) credentials = res.Credentials;
            else if (res && res.code === 0 && res.data && res.data.Credentials) credentials = res.data.Credentials;
            else if (res && res.result && res.result.Credentials) credentials = res.result.Credentials;

            if (credentials && credentials.TmpSecretId && credentials.TmpSecretKey && credentials.Token) {
              console.log("Authorization successful for external component (review).");
              callback({
                Token: credentials.Token,
                TmpSecretId: credentials.TmpSecretId,
                TmpSecretKey: credentials.TmpSecretKey
              });
            } else {
              throw new Error('获取凭证失败或格式错误 for external component (review)');
            }
          })
          .catch(err => {
            console.error("获取 SOE Token 失败 for external component (review):", err);
            wx.showToast({ title: '授权失败', icon: 'none' });
            callback(new Error('获取授权失败 for external component (review)'));
          });
      };
    },
    
    updateSoeManager(newManager) {
      if (newManager) {
        this.setData({ manager: newManager });
        this.setupSoeListeners(newManager); // 重新设置监听器
        console.log(`[${this.data.componentId}] SOE Manager updated from page (review).`);
      } else {
        this.setData({ manager: null });
        console.log(`[${this.data.componentId}] SOE Manager cleared from page (review).`);
      }
    },

    async initSoePlugin() {
      if (this.data.manager) {
        console.log("SOE Manager already initialized for this review component");
        return;
      }
      
      try {
        console.log(`[${this.data.componentId}] 开始初始化复习SOE插件`);

        const manager = await soeManager.createManager(
          this.data.componentId,
          (callback) => {
            cloudHelper.soeApi.getSoeToken()
              .then(res => {
                let credentials = null;
                if (res && res.Credentials) credentials = res.Credentials;
                else if (res && res.code === 0 && res.data && res.data.Credentials) credentials = res.data.Credentials;
                else if (res && res.result && res.result.Credentials) credentials = res.result.Credentials;

                if (credentials && credentials.TmpSecretId && credentials.TmpSecretKey && credentials.Token) {
                  callback({
                    Token: credentials.Token,
                    TmpSecretId: credentials.TmpSecretId,
                    TmpSecretKey: credentials.TmpSecretKey
                  });
                } else {
                  console.error("获取临时凭证失败或返回结构错误:", res);
                  wx.showToast({ title: '获取授权失败', icon: 'none' });
                   callback(new Error('获取授权失败'));
                }
              })
              .catch(err => {
                console.error("调用 getSoeToken 云函数异常:", err);
                wx.showToast({ title: '授权异常', icon: 'none' });
                 callback(new Error('授权异常'));
              });
          }
        );

        if (!manager) {
            console.error("Failed to get SOE recorder manager.");
            wx.showToast({ title: '评测管理器初始化失败', icon: 'none' });
            return;
        }
        
        // 保存manager实例到组件数据
        this.setData({ manager });
        
        console.log(`[${this.data.componentId}] 复习SOE Manager initialized.`);
        this.setupSoeListeners(manager);

      } catch (error) {
        console.error("Error initializing SOE plugin:", error);
        wx.showToast({ title: '评测插件异常', icon: 'none' });
      }
    },

    setupSoeListeners(manager) {
      if (!manager) return;
      console.log("Setting up SOE listeners for review component...");
      
      // 为事件添加组件过滤
      const componentId = this.data.componentId;
      
      manager.onSuccess((res) => {
        // 检查事件是否属于当前组件
        if (!this.isValidEvent(manager, res)) return;
        
        this.processSoeResult(res);
      });
      
      manager.onStop(() => {
        // 检查事件是否属于当前组件
        if (!this.isValidEvent(manager)) return;
        
        this.setData({
          isRecording: false,
          recordBtnText: '按住录音'
        });
      });
      
      manager.onStart(() => {
        // 检查事件是否属于当前组件
        if (!this.isValidEvent(manager)) return;
        
        this.setData({
          isRecording: true,
          recordBtnText: '录音中...',
          soeResult: null,
          pronAccuracy: null,
          pronFluency: null,
          pronCompletion: null,
          suggestedScore: null,
          feedbackText: '评测中...',
          feedbackColorClass: '',
          wordsResult: []
        });
      });
      
      manager.onError((res) => {
        // 检查事件是否属于当前组件
        if (!this.isValidEvent(manager, res)) return;
        
        console.error('SOE onError:', res);
        
        // 增强错误处理
        this.handleSoeError(res);
      });
      
      console.log("SOE listeners set up for review component.");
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
        feedbackColorClass: 'feedback-error'
      });
      
      // 显示用户提示
      wx.showToast({ title: userMessage, icon: 'none' });
      
      // 如果需要强制重建，执行重建操作
      if (shouldForceRebuild && this.data.componentId) {
        console.log(`[${this.data.componentId}] 强制重建SOE实例 due to error: ${errorCode}`);
        this.forceRebuildSoeManager();
      }
    },

    /**
     * 强制重建SOE管理器
     */
    async forceRebuildSoeManager() {
      try {
        if (!this.data.componentId) return;
        
        console.log(`[${this.data.componentId}] 开始强制重建复习SOE管理器`);
        
        // 清空当前manager
        this.setData({ manager: null });
        
        // 使用SOE管理器强制重建
        const newManager = await soeManager.forceRebuildComponent(
          this.data.componentId,
          (callback) => {
            cloudHelper.soeApi.getSoeToken()
              .then(res => {
                let credentials = null;
                if (res && res.Credentials) credentials = res.Credentials;
                else if (res && res.code === 0 && res.data && res.data.Credentials) credentials = res.data.Credentials;
                else if (res && res.result && res.result.Credentials) credentials = res.result.Credentials;

                if (credentials && credentials.TmpSecretId && credentials.TmpSecretKey && credentials.Token) {
                  callback({
                    Token: credentials.Token,
                    TmpSecretId: credentials.TmpSecretId,
                    TmpSecretKey: credentials.TmpSecretKey
                  });
                } else {
                  console.error("获取临时凭证失败或返回结构错误:", res);
                  callback(new Error('获取授权失败'));
                }
              })
              .catch(err => {
                console.error("调用 getSoeToken 云函数异常:", err);
                callback(new Error('授权异常'));
              });
          }
        );
        
        if (newManager) {
          // 保存新的manager实例
          this.setData({ manager: newManager });
          
          // 重新设置监听器
          this.setupSoeListeners(newManager);
          
          console.log(`[${this.data.componentId}] 复习SOE管理器重建成功`);
          
          // 更新UI提示
          this.setData({
            feedbackText: '系统已重新初始化，请重试',
            feedbackColorClass: 'feedback-info'
          });
        } else {
          throw new Error('重建失败');
        }
      } catch (error) {
        console.error(`[${this.data.componentId}] 强制重建复习SOE管理器失败:`, error);
        this.setData({
          feedbackText: '系统重建失败，请刷新页面',
          feedbackColorClass: 'feedback-error'
        });
      }
    },

    processSoeResult(res) {
      if (!res) return;

      const score = res.SuggestedScore || 0;
      const accuracy = res.PronAccuracy || 0;
      const fluency = res.PronFluency || 0;
      const completion = res.PronCompletion || 0;
      const words = res.Words || [];
      const index = this.data.currentIndex;
      const totalWordsInCurrentList = this.properties.wordList.length;

      let text = '';
      let colorClass = '';
      let isCorrect = false;
      let isLastAndCorrect = false; 

      if (score >= 85) {
        text = '非常棒！发音准确流利！';
        colorClass = 'feedback-great';
        isCorrect = true;
      } else if (score >= 70) {
        text = '不错，继续努力！';
        colorClass = 'feedback-good';
        isCorrect = true;
      } else if (score >= 50) {
        text = '还需加油，注意发音细节。';
        colorClass = 'feedback-fair';
      } else {
        text = '发音不太准确，请再试一次。';
        colorClass = 'feedback-poor';
      }

      if (isCorrect && index === totalWordsInCurrentList - 1) {
        isLastAndCorrect = true;
        text = "太棒了，本组练习完成！"; 
      }

      this.setData({
        soeResult: res,
        pronAccuracy: accuracy.toFixed(1),
        pronFluency: fluency.toFixed(1),
        pronCompletion: completion.toFixed(1),
        suggestedScore: score.toFixed(1),
        feedbackText: text,
        feedbackColorClass: colorClass,
        wordsResult: words,
        isLastWordCorrect: isLastAndCorrect 
      });

      this.triggerEvent('pronunciationevaluated', {
        isCorrect: isCorrect,
        result: res, 
        index: index 
      });
    },

    // --- 录音按钮事件 (集成权限管理，单词复习模式) ---
    async startRecording(e) {
      // 检查是否已完成或禁用状态
      if (this.data.reviewCompleted || this.data.isDisabled) {
        console.log("Review completed or disabled, recording not allowed");
        return;
      }
      
      // 检查基本条件
      if (!this.data.currentWord || !this.data.currentWord.word) {
          wx.showToast({ title: '请先加载单词', icon: 'none' });
          return;
      }
      if (this.data.isRecording) {
          console.log('Already recording, ignoring start request');
          return;
      }

      // *** 麦克风权限检查 ***
      // console.log('开始单词发音复习权限检查...');
      try {
        // 仅使用 checkBeforeRecording 进行完整的权限检查和引导流程
        const hasPermission = await micPermission.checkBeforeRecording('单词发音复习');
        if (!hasPermission) {
          console.log('麦克风权限检查失败或用户未授权，无法开始录音');
          return; 
        }
        // console.log('麦克风权限检查通过，准备开始录音');
      } catch (error) {
        console.error('权限检查过程发生意外错误:', error);
        wx.showToast({ title: '权限检查异常，请重试', icon: 'none' });
        return;
      }

      // 确保 SOE 插件已初始化
      if (!this.data.manager) {
        console.log("SOE Manager not initialized, attempting to initialize...");
        await this.initSoePlugin(); 
        if (!this.data.manager) {
          wx.showToast({ title: '评测服务初始化失败', icon: 'none' });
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
                let credentials = null;
                if (res && res.Credentials) credentials = res.Credentials;
                else if (res && res.code === 0 && res.data && res.data.Credentials) credentials = res.data.Credentials;
                else if (res && res.result && res.result.Credentials) credentials = res.result.Credentials;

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

      console.log('开始 SOE 录音，复习单词:', this.data.currentWord.word);
      const params = {
        content: this.data.currentWord.word,
        evalMode: 0, // 0: 词模式，适用于单词复习
        scoreCoeff: this.properties.scoreCoeff,
        serverType: 0, // 0: 英文
        storageMode: 0, // 0: 放弃存储
        soeAppId: this.properties.soeAppId,
        textMode: 0, // 0: 普通文本
        duration: 6000 // 最大录音时长 6秒
      };
      
      console.log("SOE 录音参数 (复习模式):", params);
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
                       let credentials = null;
                       if (res && res.Credentials) credentials = res.Credentials;
                       else if (res && res.code === 0 && res.data && res.data.Credentials) credentials = res.data.Credentials;
                       else if (res && res.result && res.result.Credentials) credentials = res.result.Credentials;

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
      if (!this.data.manager || !this.data.isRecording) {
          return;
      }
      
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

    onAudioPlay(e) {
      if (this.data.currentWord && this.data.currentWord.audioUrl) {
          this.triggerEvent('audioplay', { audioUrl: this.data.currentWord.audioUrl });
      } else {
           wx.showToast({ title: '无音频信息', icon: 'none' });
      }
    },

    nextPronunciation() {
      this.triggerEvent('requestnext', { 
        currentIndex: this.data.currentIndex
      });
    },

    completeReview() {
      console.log("Pronunciation review component: completeReview triggered");
      
      // 设置复习完成状态
      this.setData({
        reviewCompleted: true,
        isDisabled: true
      });
      
      this.triggerEvent('completereview', {
      });
    },

    onChangeTask() {
      this.triggerEvent('requestchangetask');
    }
  }
})