// miniprogram/pages/practice/index/index.js
const dataHelper = require('../../../utils/dataHelper.js'); // + 引入 dataHelper
const cloudHelper = require('../../../utils/cloudHelper.js'); // + 引入 cloudHelper 用于保存学习记录
const { CACHE_KEYS } = require('../../../utils/cacheHelper.js'); // 保留对 CACHE_KEYS 的直接引用，如果 dataHelper 内部的 cacheKey 不完全覆盖这里的需求
const app = getApp();
const soeManager = require('../../../utils/soeManager.js'); // + 引入 soeManager

Page({
  /**
   * 页面的初始数据
   */
  data: {
    activeTab: 0, // 0: 单词发音, 1: 故事阅读
    // practiceTasks: [], // 旧：从云函数加载的任务列表 - 更名为 allDayPlanItems
    allDayPlanItems: [], // 新：存储从云函数获取的所有天的计划项 (已排序)
    showTaskModal: false, // 是否显示任务选择弹窗
    selectedTask: null, // 用户当前选择的任务 (包含 planItem 信息和过滤后的 tasks)
    
    // --- 新增用户相关数据 ---
    userInfo: null, // 存储用户信息
    userProgress: { // 存储用户进度信息，提供默认值
        current_day: 1,
        completed_days: []
    },
    // ------------------------

    // --- 新增学习记录相关数据 ---
    practiceTimer: { // 练习计时器
      startTime: null, // 开始时间
      duration: 0 // 累计时长（秒）
    },
    isSubmitting: false, // 防重复提交状态
    practiceCompleted: false, // 当前练习是否已完成
    // ------------------------

    wordList: [], // 当前练习的单词列表 (用于单词模式)
    storySegments: [], // 当前练习的故事分段列表 (用于故事模式)
    currentWordIndex: 0, // 当前单词索引
    currentSegmentIndex: 0, // 当前故事段落索引
    isLoading: true, // 页面初始加载状态
    isContentLoaded: false, // 标记主要内容 (默认任务) 是否已加载完成，替代旧的 isContentLoading
    isContentLoading: false, // 用于表示单词或故事具体内容的加载状态 (例如切换任务时)
    
    soeAppId: 'soe_1009662', 
    scoreCoeff: 1.5, 
    innerAudioContext: null, 
    fullStoryContent: '', 
    storyAudioUrl: '',    
  },

  /**
   * 生命周期函数--监听页面加载
   */
  async onLoad(options) {
    this.setData({ isLoading: true, isContentLoaded: false }); // 页面开始加载
    this.initAudioContext(); 

    try {
      // 1. 加载用户信息 (优先全局/缓存，再网络)
      let userInfo = app.globalData.userInfo;
      if (!userInfo || !userInfo.learning_plan_id) {
        console.log('[PracticePage] UserInfo not in globalData or no planId, attempting to load via dataHelper...');
        userInfo = await dataHelper.getUserInfo();
        if (!userInfo || !userInfo.learning_plan_id) {
          throw new Error('获取用户信息失败 (after dataHelper)');
        }
        // app.globalData.userInfo 会在 dataHelper.getUserInfo 内部更新
      }
      this.setData({ 
        userInfo: userInfo,
        userProgress: userInfo.progress || { current_day: 1, completed_days: [] }
      });

      // 2. 加载所有练习计划项 (使用 dataHelper)
      console.log('[PracticePage] Fetching AllDayPlanItems from dataHelper...');
      const allDayPlanItems = await dataHelper.getAllPracticeItems(); // dataHelper 会处理缓存和云函数调用
      // if (allDayPlanItems && allDayPlanItems.length >= 0) { // 允许为空数组
        // cacheHelper.setCache(CACHE_KEYS.PRACTICE_ALL_DAY_PLAN_ITEMS, allDayPlanItems); // dataHelper 内部已缓存
      // } else {
        // allDayPlanItems = []; // dataHelper 失败时会返回 [],无需重新赋值
        // console.warn('获取所有练习计划失败或为空 (dataHelper):', allDayPlanItems);
      // }
      this.setData({ allDayPlanItems: allDayPlanItems || [] }); // 确保是数组

      // 3. 设置默认选中的练习任务并加载内容
      if (allDayPlanItems.length > 0 && this.data.userProgress) {
        // const currentDayForPractice = this.data.userProgress.current_day; // 旧逻辑
        // 根据 completed_days 计算默认加载的天数
        const completedDays = this.data.userProgress.completed_days || [];
        const maxCompletedDay = completedDays.length > 0 ? Math.max(...completedDays) : 0;
        const dayToLoad = maxCompletedDay === 0 ? 1 : maxCompletedDay; // 默认加载已完成的最后一天或第一天
        
        console.log(`[PracticePage] Attempting to load default task for day: ${dayToLoad}`);
        let defaultTask = allDayPlanItems.find(item => item.day === dayToLoad);
        
        if (!defaultTask && allDayPlanItems.length > 0) {
            // 如果计算出的默认天的任务不存在（例如，计划中没有这一天，或者 allDayPlanItems 不含此天）
            // 则回退到列表中的第一个 (通常是 day 1)
            defaultTask = allDayPlanItems[0]; 
            console.log(`[PracticePage] Default task for calculated day ${dayToLoad} not found, falling back to first available task: Day ${defaultTask?.day}`);
        }


        if (defaultTask) {
          this.setData({ selectedTask: defaultTask, isContentLoading: true });
          if (this.data.activeTab === 0) {
            await this.loadWordPractice(defaultTask);
          } else {
            await this.loadStoryPractice(defaultTask);
          }
        } else {
          console.log('[PracticePage] No default task could be determined.');
          // 界面上会显示 "暂无练习任务" 或 "选择练习任务"
        }
      }
      this.setData({ isContentLoaded: true }); // 标记主要内容已尝试加载
    } catch (error) {
      console.error("[PracticePage] onLoad Error:", error);
      wx.showToast({ title: error.message || '页面加载失败', icon: 'none' });
    } finally {
      this.setData({ isLoading: false }); // 页面加载结束
      // 启动练习计时器
      this.startPracticeTimer();
    }
  },

  /**
   * 生命周期函数--监听页面卸载
   */
  onUnload() {
    this.destroyAudioContext(); 
    this.stopPracticeTimer(); // 停止计时器
  },

  // 旧的 loadPracticeTasksAndDefault 方法可以移除或大幅修改，其核心功能已移入 onLoad
  // async loadPracticeTasksAndDefault() { ... }


  /**
   * 切换标签页
   */
  async switchTab(e) {
    const newTab = parseInt(e.currentTarget.dataset.tab);
    if (this.data.activeTab === newTab) {
      return;
    }

    if (this.data.innerAudioContext) {
      this.data.innerAudioContext.stop();
    }

    this.setData({
      activeTab: newTab,
      selectedTask: null, // 清空选择，等待重新加载或选择
      wordList: [],
      storySegments: [],
      currentWordIndex: 0,
      currentSegmentIndex: 0,
      isContentLoading: false, 
      fullStoryContent: '',
      storyAudioUrl: '',
      // 重置练习状态
      practiceCompleted: false,
      isSubmitting: false
    });

    // 重启计时器
    this.startPracticeTimer();

    // 如果 allDayPlanItems 已加载，则加载新 Tab 下的默认任务
    if (this.data.allDayPlanItems.length > 0 && this.data.userProgress) {
        // const currentDayForPractice = this.data.userProgress.current_day; // 旧逻辑
        // 根据 completed_days 计算默认加载的天数
        const completedDays = this.data.userProgress.completed_days || [];
        const maxCompletedDay = completedDays.length > 0 ? Math.max(...completedDays) : 0;
        const dayToLoad = maxCompletedDay === 0 ? 1 : maxCompletedDay; // 默认加载已完成的最后一天或第一天

        console.log(`[PracticePage] switchTab: Attempting to load default task for day: ${dayToLoad}`);
        let defaultTask = this.data.allDayPlanItems.find(item => item.day === dayToLoad);
        
        if (!defaultTask && this.data.allDayPlanItems.length > 0) {
            defaultTask = this.data.allDayPlanItems[0]; // 回退到第一个
            console.log(`[PracticePage] switchTab: Default task for calculated day ${dayToLoad} not found, falling back to first available task: Day ${defaultTask?.day}`);
        }

        if (defaultTask) {
            this.setData({
                selectedTask: defaultTask,
                isContentLoading: true
            });
            if (newTab === 0) { // 单词练习
               await this.loadWordPractice(defaultTask);
            } else { // 故事练习
               await this.loadStoryPractice(defaultTask);
            }
        }
    }
  },

  /**
   * 显示任务选择弹窗
   */
  showTaskModal() {
    if (this.data.allDayPlanItems.length === 0) {
      wx.showToast({ title: '暂无可选练习任务', icon: 'none' });
      return;
    }
    this.setData({ showTaskModal: true });
  },

  hideTaskModal() {
    this.setData({ showTaskModal: false });
  },

  /**
   * 处理任务选择弹窗确认事件
   */
  async handleTaskSelected(e) { // 标记为 async
    if (!e.detail || !e.detail.selectedPlanItem) {
       console.warn('任务选择事件未返回有效数据');
       this.setData({ showTaskModal: false });
       return;
    }
    const selectedPlanItem = e.detail.selectedPlanItem;
    console.log('[PracticePage] Task selected from modal:', selectedPlanItem);

    if (this.data.innerAudioContext) {
        this.data.innerAudioContext.stop();
    }

    this.setData({
      selectedTask: selectedPlanItem,
      showTaskModal: false,
      wordList: [], 
      storySegments: [],
      currentWordIndex: 0,
      currentSegmentIndex: 0,
      isContentLoading: true, 
      fullStoryContent: '',
      storyAudioUrl: '',
      // 重置练习状态
      practiceCompleted: false,
      isSubmitting: false
    });

    // 重启计时器
    this.startPracticeTimer();

    if (this.data.activeTab === 0) { 
      await this.loadWordPractice(selectedPlanItem);
    } else { 
      await this.loadStoryPractice(selectedPlanItem);
    }
  },

  /**
   * 加载单词练习内容
   * @param {object} planItem - 选中的计划项数据
   */
  async loadWordPractice(planItem) {
    console.log("[PracticePage] 加载单词练习 for planItem:", planItem);
    this.setData({ isContentLoading: true, wordList: [] }); 

    try {
      let phonicsRuleIds = [];
      if (planItem && Array.isArray(planItem.tasks)) {
        planItem.tasks.forEach(task => {
          if (task.type === 'phonics' && Array.isArray(task.content_ids)) {
            phonicsRuleIds = phonicsRuleIds.concat(task.content_ids);
          }
        });
        phonicsRuleIds = [...new Set(phonicsRuleIds)];
      }

      if (phonicsRuleIds.length === 0) {
        console.warn("[PracticePage] 选择的任务中未找到有效的 phonics_rule_ids for words");
        wx.showToast({ title: '未找到关联的拼读规则', icon: 'none' });
        this.setData({ isContentLoading: false, selectedTask: this.data.selectedTask ? this.data.selectedTask : null });
        return;
      }
      console.log("[PracticePage] Found phonicsRuleIds for words:", phonicsRuleIds);
      
      // --- 使用 dataHelper 加载单词 ---
      console.log(`[PracticePage] Fetching words from dataHelper for rules ${phonicsRuleIds.join(',')}`);
      const processedWords = await dataHelper.getWordsByPhonicsRuleIds(phonicsRuleIds, { limit: 100 }); 
      // dataHelper 内部已处理缓存、云函数调用、媒体链接转换
      // --- dataHelper 调用结束 ---

      console.log("[PracticePage] Processed words from dataHelper:", processedWords);
      if (processedWords && processedWords.length >= 0) { // 允许空数组
        this.setData({
          wordList: processedWords, 
          currentWordIndex: 0,
          isContentLoading: false 
        });
        if (processedWords.length > 0) {
          wx.showToast({ title: '单词加载完成', icon: 'none', duration: 1000 });
        } else {
          wx.showToast({ title: '未找到相关单词', icon: 'none', duration: 1500 });
        }
      } else {
        console.warn('[PracticePage] 加载单词失败或列表为空 (dataHelper):', processedWords);
        wx.showToast({ title: '未找到相关单词', icon: 'none' });
        this.setData({ isContentLoading: false, wordList:[], selectedTask: this.data.selectedTask ? this.data.selectedTask : null });
        return; // 确保在处理失败时也 return
      }

    } catch (error) {
      console.error('[PracticePage] 加载单词练习内容异常:', error);
      wx.showToast({ title: '加载单词出错', icon: 'none' });
      this.setData({ isContentLoading: false, wordList:[], selectedTask: this.data.selectedTask ? this.data.selectedTask : null });
    }
  },

  /**
   * 加载故事练习内容并分段
   * @param {object} planItem - 选中的计划项数据
   */
  async loadStoryPractice(planItem) {
    console.log("[PracticePage] 加载故事练习 for planItem:", planItem);
    this.setData({ isContentLoading: true, storySegments: [], fullStoryContent: '', storyAudioUrl: '' });

    try {
      let storyId = null;
      if (planItem && Array.isArray(planItem.tasks)) {
        const storyTask = planItem.tasks.find(task => task.type === 'story');
        if (storyTask && Array.isArray(storyTask.content_ids) && storyTask.content_ids.length > 0) {
          storyId = storyTask.content_ids[0]; 
        }
      }

      if (!storyId) {
        console.warn("[PracticePage] 选择的任务中未找到有效的 story_id");
        wx.showToast({ title: '未找到关联的故事ID', icon: 'none' });
        this.setData({ isContentLoading: false, selectedTask: this.data.selectedTask ? this.data.selectedTask : null });
        return;
      }
      console.log("[PracticePage] Found storyId:", storyId);

      // --- 使用 dataHelper 加载故事 --- 
      console.log(`[PracticePage] Fetching story ${storyId} from dataHelper.`);
      const stories = await dataHelper.getStoriesContent([storyId]); // getStoriesContent 期望 id 数组
      // dataHelper 内部已处理缓存、云函数调用、媒体链接转换和分段
      // --- dataHelper 调用结束 ---
      
      if (stories && stories.length > 0) {
        const storyDataForComponent = stories[0]; // 获取单个故事对象
        console.log("[PracticePage] Processed story data from dataHelper:", storyDataForComponent);
        
        if (!storyDataForComponent.content) { // 检查故事内容是否为空
             console.warn('[PracticePage] 故事内容为空 (dataHelper):', storyId);
             wx.showToast({ title: '故事内容为空', icon: 'none' });
             this.setData({ isContentLoading: false, selectedTask: this.data.selectedTask ? this.data.selectedTask : null });
             return;
        }

        this.setData({
          storySegments: storyDataForComponent.segments || [], // dataHelper 返回的 segments
          currentSegmentIndex: 0,
          fullStoryContent: storyDataForComponent.content || '', 
          storyAudioUrl: storyDataForComponent.audioUrl || '', 
          isContentLoading: false
        });
        if (storyDataForComponent.segments && storyDataForComponent.segments.length > 0) {
           wx.showToast({ title: '故事加载完成', icon: 'none', duration: 1000 });
        }
      } else {
        console.warn('[PracticePage] 加载故事失败或未找到 (dataHelper):', stories);
        wx.showToast({ title: '未找到相关故事', icon: 'none' });
        this.setData({ isContentLoading: false, storySegments:[], selectedTask: this.data.selectedTask ? this.data.selectedTask : null });
        return; // 确保处理失败时也 return
      }

    } catch (error) {
      console.error('[PracticePage] 加载故事练习内容异常:', error);
      wx.showToast({ title: '加载故事出错', icon: 'none' });
      this.setData({ isContentLoading: false, storySegments:[], selectedTask: this.data.selectedTask ? this.data.selectedTask : null });
    }
  },

  handleRequestNext(e) {
    console.log("[PracticePage] 收到 requestnext 事件");
    if (this.data.activeTab === 0) { 
        if (this.data.currentWordIndex < this.data.wordList.length - 1) {
            this.setData({ currentWordIndex: this.data.currentWordIndex + 1 });
        } else {
            // wx.showToast({ title: '已经是最后一个单词', icon: 'none' }); // 可以不提示，让组件处理完成状态
        }
    } else { 
        if (this.data.currentSegmentIndex < this.data.storySegments.length - 1) {
            this.setData({ currentSegmentIndex: this.data.currentSegmentIndex + 1 });
        } else {
            // wx.showToast({ title: '已经是最后一段', icon: 'none' });
        }
    }
  },

  /**
   * 处理练习完成事件
   */
  async handleComplete(e) {
    console.log("[PracticePage] 收到 complete 事件");
    
    // 防重复提交检查
    if (this.data.isSubmitting || this.data.practiceCompleted) {
      console.log("[PracticePage] 练习已完成或正在提交中，忽略重复操作");
      return;
    }

    this.setData({ isSubmitting: true });

    try {
      // 停止计时器并获取练习时长
      const duration = this.stopPracticeTimer();
      
      // 确定内容类型
      const contentType = this.data.activeTab === 0 ? 
        'practice-pronunciation-word' : 'practice-pronunciation-story';
      
      // 验证必要数据
      if (!this.data.selectedTask || !this.data.userInfo) {
        throw new Error('缺少必要的任务或用户信息');
      }

      // 构建学习记录数据
      const recordData = {
        contentType,
        contentId: this.data.selectedTask.plan_item_id,
        planId: this.data.userInfo.learning_plan_id,
        planItemId: this.data.selectedTask.plan_item_id,
        dayCompleted: this.data.selectedTask.day,
        duration: duration
      };

      console.log("[PracticePage] 准备保存学习记录:", recordData);

      // 调用云函数保存学习记录
      const result = await cloudHelper.recordApi.saveRecord(recordData);
      
      if (result && result.code === 0) {
        // 保存成功
        this.setData({ practiceCompleted: true });
        
        // 根据返回结果显示不同的提示信息
        if (result.data && result.data.updated) {
          wx.showToast({ 
            title: '练习完成！记录已更新', 
            icon: 'success',
            duration: 2000
          });
        } else {
          wx.showToast({ 
            title: '练习完成！', 
            icon: 'success',
            duration: 2000
          });
        }
        
        console.log("[PracticePage] 学习记录保存成功:", result);
        
        // 清除进度缓存（如果有的话）
        if (dataHelper.clearProgressCache) {
          dataHelper.clearProgressCache();
        }
        
      } else {
        // 保存失败，但不影响用户体验
        console.error("[PracticePage] 学习记录保存失败:", result);
        wx.showToast({ 
          title: '练习完成！（记录保存失败）', 
          icon: 'none',
          duration: 2000
        });
        this.setData({ practiceCompleted: true });
      }
      
    } catch (error) {
      console.error("[PracticePage] 处理练习完成时发生错误:", error);
      wx.showToast({ 
        title: error.message || '保存失败，请重试', 
        icon: 'none',
        duration: 2000
      });
      
      // 即使保存失败，也标记为完成，避免用户重复操作
      this.setData({ practiceCompleted: true });
      
    } finally {
      this.setData({ isSubmitting: false });
    }
  },

  /**
   * 处理重试事件
   */
  handleRetry(e) {
    console.log("[PracticePage] 收到 retry 事件");
    
    // 重置练习状态
    this.setData({
      currentWordIndex: this.data.activeTab === 0 ? 0 : this.data.currentWordIndex,
      currentSegmentIndex: this.data.activeTab === 1 ? 0 : this.data.currentSegmentIndex,
      practiceCompleted: false,
      isSubmitting: false
    });
    
    // 重启计时器
    this.startPracticeTimer();
    
    wx.showToast({ title: '重新开始练习', icon: 'none' });
  },

   handlePronunciationEvaluated(e) {
       const { isCorrect, result, index } = e.detail;
       console.log(`[PracticePage] 第 ${index + 1} 项评测结果: ${isCorrect ? '正确' : '错误'}`, result);
   },

  async handleAudioPlay(e) {
    const audioUrl = e.detail.audioUrl; // 这个 audioUrl 应该是 dataHelper 处理过的 HTTPS 链接
    const playType = e.detail.type || 'segment'; 

    console.log(`[PracticePage] handleAudioPlay received audioUrl: ${audioUrl}, type: ${playType}`);

    if (!audioUrl) {
      wx.showToast({ title: '无音频链接', icon: 'none' });
      return;
    }
    if (!this.data.innerAudioContext) {
      this.initAudioContext();
    }

    // dataHelper 应该已经返回了 https 链接，如果 resolveCloudFileURL 在 dataHelper 内部被可靠调用
    // const finalAudioUrl = await this.getCloudFileURL(audioUrl); // 此行应被移除或确认 audioUrl 已是 HTTPS
    const finalAudioUrl = audioUrl; // 直接使用从 dataHelper 获取的 audioUrl
    console.log('[PracticePage] Final audio URL to play:', finalAudioUrl);

    if (!finalAudioUrl || (!finalAudioUrl.startsWith('http://') && !finalAudioUrl.startsWith('https://'))) {
      console.warn('[PracticePage] Invalid audio URL for playback:', finalAudioUrl);
      wx.showToast({ title: '无效音频链接', icon: 'none' });
      return;
    }

    const audioCtx = this.data.innerAudioContext;
    try {
      audioCtx.stop();
      audioCtx.src = finalAudioUrl;
      audioCtx.play();
    } catch (err) {
      console.error('[PracticePage] Error setting audio source or playing:', err);
      wx.showToast({ title: '播放失败', icon: 'none' });
    }
  },

  initAudioContext() {
    if (this.data.innerAudioContext) {
      this.destroyAudioContext();
    }
    const innerAudioContext = wx.createInnerAudioContext({});
    innerAudioContext.onPlay(() => { console.log('[PracticePage] Audio started playing'); });
    innerAudioContext.onEnded(() => { console.log('[PracticePage] Audio ended'); });
    innerAudioContext.onError((res) => {
      console.error('[PracticePage] Audio error:', res.errMsg, res.errCode);
      wx.showToast({ title: '音频播放错误', icon: 'none' });
    });
    this.setData({ innerAudioContext });
    console.log('[PracticePage] Audio context initialized.');
  },

  destroyAudioContext() {
    if (this.data.innerAudioContext) {
      this.data.innerAudioContext.destroy();
      this.setData({ innerAudioContext: null });
      console.log('[PracticePage] Audio context destroyed.');
    }
  },

  // getCloudFileURL 方法应被移除，因其功能已由 dataHelper.resolveCloudFileURL 替代
  // async getCloudFileURL(cloudPath) { ... }

  /**
   * 启动练习计时器
   */
  startPracticeTimer() {
    const now = Date.now();
    this.setData({
      'practiceTimer.startTime': now,
      'practiceTimer.duration': 0
    });
    console.log('[PracticePage] 练习计时器已启动');
  },

  /**
   * 停止练习计时器并计算总时长
   */
  stopPracticeTimer() {
    const { startTime } = this.data.practiceTimer;
    if (startTime) {
      const duration = Math.floor((Date.now() - startTime) / 1000); // 转换为秒
      this.setData({
        'practiceTimer.duration': duration,
        'practiceTimer.startTime': null
      });
      console.log(`[PracticePage] 练习计时器已停止，总时长: ${duration}秒`);
      return duration;
    }
    return 0;
  },

  /**
   * 获取当前练习时长（秒）
   */
  getCurrentPracticeDuration() {
    const { startTime } = this.data.practiceTimer;
    if (startTime) {
      return Math.floor((Date.now() - startTime) / 1000);
    }
    return this.data.practiceTimer.duration || 0;
  },

  /**
   * 生命周期函数--监听页面显示
   */
  onShow() {
    console.log('[PracticePage] onShow');
    // 重新激活计时器等逻辑...
    this.startPracticeTimer(); 

    // 主动管理 SOE 实例
    this.rebuildSoeForActiveComponent();
  },

  /**
   * 生命周期函数--监听页面隐藏
   */
  onHide() {
    console.log('[PracticePage] onHide');
    // 页面隐藏时暂停计时器等逻辑...
    this.stopPracticeTimer();
    this.destroyAudioContext(); // 确保音频也停止和销毁

    // 主动清理 SOE 实例
    this.cleanupSoeForAllComponents();
  },

  async rebuildSoeForActiveComponent() {
    try {
      if (this.data.activeTab === 0) {
        const wordPracticeComp = this.selectComponent('#wordPractice');
        if (wordPracticeComp && typeof wordPracticeComp.getSoeComponentId === 'function') {
          const componentId = wordPracticeComp.getSoeComponentId();
          const authCallback = wordPracticeComp.getSoeAuthCallback();
          if (componentId && authCallback) {
            console.log(`[PracticePage] Rebuilding SOE for wordPractice: ${componentId}`);
            const newManager = await soeManager.forceRebuildComponent(componentId, authCallback);
            if (typeof wordPracticeComp.updateSoeManager === 'function') {
              wordPracticeComp.updateSoeManager(newManager);
            }
          } else {
            console.warn('[PracticePage] wordPracticeComp missing getSoeComponentId or getSoeAuthCallback');
          }
        } else {
          console.log('[PracticePage] wordPracticeComp not found or not ready in onShow for SOE rebuild.');
        }
      } else if (this.data.activeTab === 1) {
        const storyPracticeComp = this.selectComponent('#storyPractice');
        if (storyPracticeComp && typeof storyPracticeComp.getSoeComponentId === 'function') {
          const componentId = storyPracticeComp.getSoeComponentId();
          const authCallback = storyPracticeComp.getSoeAuthCallback();
          if (componentId && authCallback) {
            console.log(`[PracticePage] Rebuilding SOE for storyPractice: ${componentId}`);
            const newManager = await soeManager.forceRebuildComponent(componentId, authCallback);
            if (typeof storyPracticeComp.updateSoeManager === 'function') {
              storyPracticeComp.updateSoeManager(newManager);
            }
          } else {
            console.warn('[PracticePage] storyPracticeComp missing getSoeComponentId or getSoeAuthCallback');
          }
        } else {
          console.log('[PracticePage] storyPracticeComp not found or not ready in onShow for SOE rebuild.');
        }
      }
    } catch (error) {
      console.error('[PracticePage] Error rebuilding SOE component in onShow:', error);
      wx.showToast({ title: '评测服务更新失败', icon: 'none' });
    }
  },

  cleanupSoeForAllComponents() {
    try {
      const wordPracticeComp = this.selectComponent('#wordPractice');
      if (wordPracticeComp && typeof wordPracticeComp.getSoeComponentId === 'function') {
        const componentId = wordPracticeComp.getSoeComponentId();
        if (componentId) {
          console.log(`[PracticePage] Cleaning up SOE for wordPractice: ${componentId}`);
          soeManager.cleanupComponent(componentId);
          if (typeof wordPracticeComp.updateSoeManager === 'function') {
            wordPracticeComp.updateSoeManager(null); // 通知组件 manager 已被清理
          }
        }
      }

      const storyPracticeComp = this.selectComponent('#storyPractice');
      if (storyPracticeComp && typeof storyPracticeComp.getSoeComponentId === 'function') {
        const componentId = storyPracticeComp.getSoeComponentId();
        if (componentId) {
          console.log(`[PracticePage] Cleaning up SOE for storyPractice: ${componentId}`);
          soeManager.cleanupComponent(componentId);
          if (typeof storyPracticeComp.updateSoeManager === 'function') {
            storyPracticeComp.updateSoeManager(null); // 通知组件 manager 已被清理
          }
        }
      }
    } catch (error) {
      console.error('[PracticePage] Error cleaning up SOE components in onHide:', error);
    }
  },
})