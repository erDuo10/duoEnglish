// pages/review/index/index.js
const dataHelper = require('../../../utils/dataHelper.js'); // 引入 dataHelper
const cloudHelper = require('../../../utils/cloudHelper.js'); 
const app = getApp();
const soeManager = require('../../../utils/soeManager.js'); // + 引入 soeManager

// +++ 定义 SUBTYPE_MAP +++
// 用于将拼读规则的 type 和 subtype 组合映射为中文名称
const SUBTYPE_MAP = {
  'consonants_basic': '基础辅音',
  'consonants_digraph': '辅音组合',
  'consonants_blend': '辅音丛',
  'consonants_soft': '软辅音',
  'consonants_silent': '不发音辅音',
  'vowels_short': '短元音',
  'vowels_long': '长元音',
  'vowels_vowel_team': '元音组队', // 例如 ee, ea
  'vowels_diphthong': '双元音',   // 例如 oi, ou
  'vowels_r_controlled': 'R控制元音', // 例如 ar, or, er
  'vowels_schwa': 'Schwa音 /ə/',
  // 可以根据实际的 phonics_rules 集合中的 type 和 subtype 组合进行扩展
};

Page({
  /**
   * 页面的初始数据
   */
  data: {
    activeTab: 0, // 0: 单词卡片, 1: 发音复习, 2: 小测验
    // isLoading: false, // 旧的通用加载状态, 可根据新的加载点细化
    isPageLoading: true, // 页面初始加载状态 (获取用户信息、总计划)
    isContentLoaded: false, // 主要内容 (如默认任务的单词/测验) 是否已加载
    isWordListLoading: false, // 单词列表加载状态 (用于 Tab 0 和 Tab 1)
    isQuizLoading: false, // 测验题目加载状态 (用于 Tab 2)
    isHistoryLoading: false, // 历史记录加载状态 (用于 Tab 2)
    
    wordList: [], // 当前激活的单词列表 (用于单词复习和发音复习)
    quizQuestions: [], // 当前激活的测验题目列表
    quizTitle: '', // 当前测验的标题
    quizId: null, // +++ 新增 quizId 状态，用于存储当前测验的ID +++
    historyQuizzes: [], // 历史测验列表

    // initialWordList: [], // 不再需要预设的静态单词列表，内容完全依赖动态加载

    currentWordIndex: 0, // 用于单词复习的当前单词索引
    currentPronunciationIndex: 0, // 用于发音复习的当前单词索引

    // 新增状态，与练习页面对齐
    userInfo: null, // 用户信息
    userProgress: { // 用户进度信息，提供默认值
        current_day: 1,
        completed_days: []
    },
    allDayPlanItems: [], // 所有天的计划项 (练习和复习共用)
    selectedPlanItem: null, // 用户当前选择的计划项 (代表一天)
    showTaskModal: false, // 是否显示任务选择弹窗

    // --- 新增学习记录相关数据 ---
    reviewTimer: { // 复习计时器
      startTime: null, // 开始时间
      duration: 0 // 累计时长（秒）
    },
    isSubmitting: false, // 防重复提交状态
    reviewCompleted: false, // 当前复习是否已完成
    quizCompleted: false, // 小测验是否已完成（用于区分小测验和其他复习）
    // ------------------------

    innerAudioContext: null, // 音频上下文实例
  },

  /**
   * 生命周期函数--监听页面加载
   */
  async onLoad(options) {
    this.setData({ isPageLoading: true });
    this.initAudioContext();

    try {
      // 1. 加载用户信息 (优先全局/缓存，再网络)
      let userInfo = app.globalData.userInfo;
      if (!userInfo) {
        userInfo = await dataHelper.getUserInfo();
        // app.globalData.userInfo 会在 dataHelper.getUserInfo 内部更新
      }
      if (!userInfo) throw new Error('获取用户信息失败');
      this.setData({ 
        userInfo: userInfo,
        userProgress: userInfo.progress || { current_day: 1, completed_days: [] }
      });

      // 2. 加载所有计划项 (练习和复习共用)
      const allDayPlanItems = await dataHelper.getAllPracticeItems(); 
      if (!allDayPlanItems) throw new Error('获取学习计划失败');
      this.setData({ allDayPlanItems: allDayPlanItems || [] });

      // 3. 设置默认选中的计划项 (基于用户进度)
      let defaultPlanItem = null;
      if (this.data.allDayPlanItems.length > 0 && this.data.userProgress) {
        // const currentDayForReview = this.data.userProgress.current_day; // 旧逻辑
        // 根据 completed_days 计算默认加载的天数
        const completedDays = this.data.userProgress.completed_days || [];
        const maxCompletedDay = completedDays.length > 0 ? Math.max(...completedDays) : 0;
        const dayToLoad = maxCompletedDay === 0 ? 1 : maxCompletedDay; // 默认加载已完成的最后一天或第一天

        console.log(`[ReviewPage] Attempting to load default plan item for day: ${dayToLoad}`);
        defaultPlanItem = this.data.allDayPlanItems.find(item => item.day === dayToLoad);
        
        if (!defaultPlanItem && this.data.allDayPlanItems.length > 0) {
            defaultPlanItem = this.data.allDayPlanItems[0]; // 回退到第一天
            console.log(`[ReviewPage] Default plan item for calculated day ${dayToLoad} not found, falling back to first available task: Day ${defaultPlanItem?.day}`);
        }
      }
      this.setData({ selectedPlanItem: defaultPlanItem });

      // 4. 根据 options 设置初始 Tab (如果有)
      const initialTab = options && options.tab ? parseInt(options.tab) : 0;
      this.setData({ activeTab: initialTab });

      // 5. 加载默认选中的计划项对应的内容
      if (defaultPlanItem) {
        await this.loadContentForSelectedPlanItem();
      }

      // 6. 如果初始 Tab 是小测验，额外加载历史记录
      if (this.data.activeTab === 2 && this.data.historyQuizzes.length === 0) {
        await this.loadQuizHistory(); 
      }

      this.setData({ isContentLoaded: true });
    } catch (error) {
      console.error("[ReviewPage] onLoad Error:", error);
      wx.showToast({ title: error.message || '页面加载失败', icon: 'none' });
    } finally {
      this.setData({ isPageLoading: false });
      // 启动复习计时器
      this.startReviewTimer();
    }
  },

  /**
   * 生命周期函数--监听页面初次渲染完成
   */
  onReady() {

  },

  /**
   * 生命周期函数--监听页面显示
   */
  onShow() {
    console.log('[ReviewPage] onShow');
    // 启动或恢复计时器等逻辑
    this.startReviewTimer();

    // 主动管理 SOE 实例 (仅当发音复习Tab活动时)
    if (this.data.activeTab === 1) {
      this.rebuildSoeForPronunciationReview();
    }
  },

  /**
   * 生命周期函数--监听页面隐藏
   */
  onHide() {
    console.log('[ReviewPage] onHide');
    // 停止计时器、音频等
    this.stopReviewTimer();
    this.destroyAudioContext();

    // 主动清理 SOE 实例 (仅当发音复习Tab可能持有实例时)
    // 这里无论 activeTab 是什么都尝试清理，以防万一
    this.cleanupSoeForPronunciationReview();
  },

  /**
   * 生命周期函数--监听页面卸载
   */
  onUnload() {
    this.destroyAudioContext();
    this.stopReviewTimer(); // 停止计时器
  },

  /**
   * 启动复习计时器
   */
  startReviewTimer() {
    const now = Date.now();
    this.setData({
      'reviewTimer.startTime': now,
      'reviewTimer.duration': 0
    });
    console.log('[ReviewPage] 复习计时器已启动');
  },

  /**
   * 停止复习计时器并计算总时长
   */
  stopReviewTimer() {
    const { startTime } = this.data.reviewTimer;
    if (startTime) {
      const duration = Math.floor((Date.now() - startTime) / 1000); // 转换为秒
      this.setData({
        'reviewTimer.duration': duration,
        'reviewTimer.startTime': null
      });
      console.log(`[ReviewPage] 复习计时器已停止，总时长: ${duration}秒`);
      return duration;
    }
    return 0;
  },

  /**
   * 获取当前复习时长（秒）
   */
  getCurrentReviewDuration() {
    const { startTime } = this.data.reviewTimer;
    if (startTime) {
      return Math.floor((Date.now() - startTime) / 1000);
    }
    return this.data.reviewTimer.duration || 0;
  },

  /**
   * 页面相关事件处理函数--监听用户下拉动作
   */
  onPullDownRefresh() { /* 可实现下拉刷新逻辑 */ },

  /**
   * 页面上拉触底事件的处理函数
   */
  onReachBottom() { /* 可实现上拉加载更多历史等 */ },

  /**
   * 用户点击右上角分享
   */
  onShareAppMessage() { /* 分享逻辑 */ },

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
      wordList: [], 
      quizQuestions: [],
      quizTitle: '',
      quizId: null, // +++ 切换Tab时重置 quizId +++
      currentWordIndex: 0,
      currentPronunciationIndex: 0,
      // 重置复习状态
      reviewCompleted: false,
      quizCompleted: false,
      isSubmitting: false
    });

    if (this.data.selectedPlanItem) {
      await this.loadContentForSelectedPlanItem();
    }

    if (newTab === 2 && this.data.historyQuizzes.length === 0) {
      await this.loadQuizHistory();
    }

    // 重启计时器
    this.startReviewTimer();
  },

  /**
   * 新增方法：加载当前选中计划项的内容
   */
  async loadContentForSelectedPlanItem() {
    const { selectedPlanItem, activeTab } = this.data;
    this.setData({ wordList: [], quizQuestions: [], quizTitle: '', quizId: null }); // +++ 先清空旧内容, 包括 quizId +++

    if (!selectedPlanItem) {
      // wx.showToast({ title: '请先选择一个任务', icon: 'none' });
      console.warn('[ReviewPage] loadContentForSelectedPlanItem: No selectedPlanItem.');
      return;
    }

    // 从选中的天计划中提取所有 phonics 类型的任务的 content_ids
    let phonicsRuleIds = [];
    if (selectedPlanItem.tasks && Array.isArray(selectedPlanItem.tasks)) {
      selectedPlanItem.tasks.forEach(task => {
        if (task.type === 'phonics' && Array.isArray(task.content_ids)) {
          phonicsRuleIds = phonicsRuleIds.concat(task.content_ids);
        }
      });
      phonicsRuleIds = [...new Set(phonicsRuleIds)]; // 去重
    }

    if (phonicsRuleIds.length === 0) {
      // wx.showToast({ title: '当前任务没有拼读内容', icon: 'none' });
      console.warn('[ReviewPage] loadContentForSelectedPlanItem: No phonicsRuleIds found for the selected day.');
      // 即使没有拼读规则，小测验的Tab仍可能需要加载历史记录，这在switchTab和onLoad中处理
      // 对于小测验Tab，如果 rules 为空，后续 quizTitle 会显示 "当天无测验"
      if (activeTab === 2) {
        this.setData({ quizQuestions: [], quizTitle: '当前任务不含拼读规则，无法生成测验', quizId: null });
      }
      return;
    }

    try {
      if (activeTab === 0 || activeTab === 1) { // 单词复习或发音复习
        this.setData({ isWordListLoading: true });
        const words = await dataHelper.getWordsByPhonicsRuleIds(phonicsRuleIds, { limit: 100 });
        this.setData({ 
          wordList: words || [], 
          currentWordIndex: 0,
          currentPronunciationIndex: 0 
        });
      } else if (activeTab === 2) { // 小测验
        this.setData({ isQuizLoading: true });
        
        // 并行获取测验题目和相关的拼读规则详情
        const quizzesPromise = dataHelper.getQuizzesContent(phonicsRuleIds);
        const phonicsDetailsPromise = dataHelper.getPhonicsContent(phonicsRuleIds);
        const [quizzes, phonicsDetails] = await Promise.all([quizzesPromise, phonicsDetailsPromise]);

        let generatedQuizTitle = selectedPlanItem.title || `第 ${selectedPlanItem.day} 天小测验`; // 初始默认标题

        if (phonicsDetails && phonicsDetails.length > 0) {
          let categoryName = '';
          // 尝试从第一个规则获取分类，并检查所有规则是否同类
          const firstRule = phonicsDetails[0];
          const subtypeKey = `${firstRule.type}_${firstRule.subtype}`;
          
          if (SUBTYPE_MAP[subtypeKey]) {
            categoryName = SUBTYPE_MAP[subtypeKey];
            // 检查是否所有规则都属于这个子类型，以确保标题准确性
            const allSameSubtype = phonicsDetails.every(rule => `${rule.type}_${rule.subtype}` === subtypeKey);
            if (!allSameSubtype) {
              // 如果子类型不同，但主类型（如 'vowels', 'consonants'）相同，可以考虑使用主类型名
              // 这里简化处理：如果子类型不完全一致，则不使用特定子类型名，而是通用标题或规则列表
              const allSameType = phonicsDetails.every(rule => rule.type === firstRule.type);
              if (allSameType) {
                // 可根据需要，为主类型（如 '元音', '辅音'）查找一个通用名称
                // 为简单起见，此处若子类型不同，则不显示特定分类名，而是显示规则列表
                categoryName = ''; // 清空，以便后续逻辑生成规则列表型标题
              } else {
                categoryName = ''; // 类型也不同，不显示分类
              }
            }
          } else {
            // 如果 SUBTYPE_MAP 中没有，尝试从规则本身的 title 中提取 (例如 "短元音 a /æ/")
             const titleParts = (firstRule.title || '').split(' ');
             if (titleParts.length > 1) categoryName = titleParts[0]; // 取第一个词作为分类
          }

          const ruleSummaries = phonicsDetails.map(rule => `${rule.letter || ''}${rule.phonetic || ''}`).filter(s => s.trim()).join(', ');

          if (categoryName && ruleSummaries) {
            generatedQuizTitle = `${categoryName}: ${ruleSummaries}`;
          } else if (ruleSummaries) {
            generatedQuizTitle = `相关规则: ${ruleSummaries}`;
          } else {
            // 如果无法生成描述性标题，保留 planItem.title 或基于 phonicsRuleIds (如果 quizzes[0].title 也不可用)
            // generatedQuizTitle 已被初始化为 selectedPlanItem.title
          }
        }
        
        if (quizzes && quizzes.length > 0) {
            const currentQuiz = quizzes[0]; 
            // 使用生成的标题，如果 quizzes[0].title (来自DB) 存在且更合适，可以优先用它
            // 但当前需求是生成描述性标题，所以覆盖
            this.setData({
                quizQuestions: currentQuiz.questions || [],
                quizTitle: generatedQuizTitle, // 使用新生成的、更具描述性的标题
                quizId: currentQuiz.id || null 
            });
        } else {
            this.setData({ quizQuestions: [], quizTitle: '当天无测验题目', quizId: null }); 
        }
      }
    } catch (error) {
      console.error(`[ReviewPage] Error loading content for Tab ${activeTab}:`, error);
      wx.showToast({ title: '内容加载失败', icon: 'none' });
      if (activeTab === 2) {
        this.setData({ quizQuestions: [], quizTitle: '测验加载失败', quizId: null });
      }
    } finally {
      this.setData({ 
        isWordListLoading: false, 
        isQuizLoading: false 
      });
    }
  },

  /**
   * 任务选择弹窗相关方法
   */
  showTaskModal() {
    if (this.data.allDayPlanItems.length === 0) {
        wx.showToast({ title: '暂无可选任务', icon: 'none' });
        return;
    }
    this.setData({ showTaskModal: true });
  },

  hideTaskModal() {
    this.setData({ showTaskModal: false });
  },

  async handleTaskSelected(e) {
    const planItem = e.detail.selectedPlanItem; // 确保事件名和数据结构正确
    if (!planItem) return;

    this.setData({
      selectedPlanItem: planItem,
      showTaskModal: false,
      wordList: [],
      quizQuestions: [],
      quizTitle: '',
      quizId: null, // +++ 更换任务时重置 quizId +++
      currentWordIndex: 0,
      currentPronunciationIndex: 0,
      // 重置复习状态
      reviewCompleted: false,
      quizCompleted: false,
      isSubmitting: false
    });
    
    // 重启计时器
    this.startReviewTimer();
    
    await this.loadContentForSelectedPlanItem();
  },
  
  /**
   * 子组件请求更换任务
   */
  handleChangeTaskRequested() {
    this.showTaskModal();
  },

  /**
   * 单词复习 - 处理标记事件
   */
  async handleWordMark(e) {
    const { known, index } = e.detail; // 子组件不再传递 reviewItemId
    const { wordList, selectedPlanItem } = this.data;

    if (!selectedPlanItem || index === undefined || index >= wordList.length) {
      console.warn('[ReviewPage] handleWordMark: Invalid state or event detail.');
      return;
    }

    // 此处可以添加逻辑，将 known 状态和 selectedPlanItem.day, wordList[index].id 等信息发送到后端记录
    console.log(`[ReviewPage] Day ${selectedPlanItem.day}, Word '${wordList[index].word}' marked as ${known ? 'known' : 'unknown'}`);

    const isLastWord = index === wordList.length - 1;
    if (isLastWord) {
      // 保存学习记录
      await this.saveReviewRecord('review-known-word');
      wx.showToast({ title: '本组复习完成！', icon: 'success' });
      // 用户可以通过 "更换任务" 按钮选择新任务，或者页面可以有其他交互引导
      // this.setData({ selectedPlanItem: null }); // 选项：清空当前选中任务，让用户重新选择
    } else {
      this.setData({ currentWordIndex: index + 1 });
    }
  },

  /**
   * 发音复习 - 处理评测结果
   */
  handlePronunciationEvaluated(e) {
    const { isCorrect, result, index } = e.detail; // 子组件不再传递 reviewItemId
    const { wordList, selectedPlanItem } = this.data;

    if (!selectedPlanItem || index === undefined || index >= wordList.length) {
      console.warn('[ReviewPage] handlePronunciationEvaluated: Invalid state or event detail.');
      return;
    }

    // 此处可以添加逻辑，记录发音得分等
    console.log(`[ReviewPage] Day ${selectedPlanItem.day}, Word '${wordList[index].word}' pronunciation evaluated. Correct: ${isCorrect}, Score: ${result?.SuggestedScore}`);
    
    // 具体的完成逻辑和下一词逻辑由子组件的 requestnext 和 completereview 控制
    // 父页面主要负责记录和状态同步（如果需要跨天或持久化）
  },

  /**
   * 发音复习 - 处理下一词请求
   */
  handleRequestNextPronunciation(e) {
    const { currentIndex } = e.detail;
    if (this.data.selectedPlanItem && currentIndex < this.data.wordList.length - 1) {
      this.setData({ currentPronunciationIndex: currentIndex + 1 });
    } else {
      // 已经是最后一个或没有选中任务
    }
  },

  /**
   * 发音复习 - 处理完成事件
   */
  async handleCompletePronunciationReview(e) {
    // 保存学习记录
    await this.saveReviewRecord('review-pronunciation-word');
    wx.showToast({ title: '本组发音练习完成！', icon: 'success' });
    // 用户可以通过 "更换任务" 按钮选择新任务
    // this.setData({ selectedPlanItem: null }); // 选项：清空当前选中任务
  },

  /**
   * 小测验 - 处理提交事件
   */
  async handleSubmitQuiz(e) {
    const { answers, score, correctCount, totalCount, quizId, questionsInThisAttempt, quizTitle: submittedQuizTitle } = e.detail;
    const { selectedPlanItem } = this.data;

    // 防重复提交检查
    if (this.data.isSubmitting) {
      console.log("[ReviewPage] 测验正在提交中，忽略重复操作");
      return;
    }

    if (!selectedPlanItem) {
        console.error("[ReviewPage] handleSubmitQuiz: No selectedPlanItem to associate with the quiz record.");
        wx.showToast({ title: '提交失败，无任务上下文', icon: 'none' });
        return;
    }

    // this.setData({ isSubmitting: true });

    try {
      // 停止计时器并获取复习时长
      const duration = this.stopReviewTimer();
      
      const res = await cloudHelper.recordApi.saveRecord({
        planId: selectedPlanItem.plan_id, // 优先使用 data 中已设置的
        planItemId: selectedPlanItem.plan_item_id, // 使用每日计划项ID作为内容ID
        duration: duration, // 使用实际计时器时长
        dayCompleted: selectedPlanItem.day,
        contentType: 'quiz',
        contentId: quizId || selectedPlanItem.plan_item_id, // 如果 quizId 不可用，用 plan_item_id 作为关联
        score: score,
        correctCount: correctCount,
        totalCount: totalCount,
        answers: answers, 
        questionsInThisAttempt: questionsInThisAttempt, 
        quizTitle: submittedQuizTitle || this.data.quizTitle || `第 ${selectedPlanItem.day} 天测验`,
        quizPlanDay: selectedPlanItem.day // 额外记录关联的计划天
      });

      if (res && res.code === 0 && res.data?._id) {
        // 设置小测验完成状态，但不设置reviewCompleted，让组件自己处理详情显示
        this.setData({ quizCompleted: true });
        wx.showToast({ title: `测验完成，得分: ${score}分`, icon: 'success' });
        //this.loadQuizHistory(); // 刷新历史记录
        
        // 清除进度缓存（如果有的话）
        if (dataHelper.clearProgressCache) {
          dataHelper.clearProgressCache();
        }
        
        console.log("[ReviewPage] 小测验记录保存成功，组件将显示详情页面");
        
      } else {
         throw new Error(res?.message || '保存记录失败');
      }
    } catch (error) {
       console.error("[ReviewPage] 提交测验失败:", error);
       wx.showToast({ title: `提交失败: ${error.message || '请稍后重试'}`, icon: 'none' });
    } finally {
      this.setData({ isSubmitting: false });
    }
  },

  /**
   * 保存复习学习记录的通用方法
   * @param {string} contentType - 内容类型
   */
  async saveReviewRecord(contentType) {
    // 防重复提交检查
    if (this.data.isSubmitting || this.data.reviewCompleted) {
      console.log("[ReviewPage] 复习已完成或正在提交中，忽略重复操作");
      return;
    }

    this.setData({ isSubmitting: true });

    try {
      // 停止计时器并获取复习时长
      const duration = this.stopReviewTimer();
      
      // 验证必要数据
      if (!this.data.selectedPlanItem || !this.data.userInfo) {
        throw new Error('缺少必要的任务或用户信息');
      }

      // 构建学习记录数据
      const recordData = {
        contentType,
        contentId: this.data.selectedPlanItem.plan_item_id,
        planId: this.data.userInfo.learning_plan_id,
        planItemId: this.data.selectedPlanItem.plan_item_id,
        dayCompleted: this.data.selectedPlanItem.day,
        duration: duration
      };

      console.log("[ReviewPage] 准备保存学习记录:", recordData);

      // 调用云函数保存学习记录
      const result = await cloudHelper.recordApi.saveRecord(recordData);
      
      if (result && result.code === 0) {
        // 保存成功
        this.setData({ reviewCompleted: true });
        
        // 根据返回结果显示不同的提示信息
        if (result.data && result.data.updated) {
          wx.showToast({ 
            title: '复习完成！记录已更新', 
            icon: 'success',
            duration: 2000
          });
        } else {
          wx.showToast({ 
            title: '复习完成！', 
            icon: 'success',
            duration: 2000
          });
        }
        
        console.log("[ReviewPage] 学习记录保存成功:", result);
        
        // 清除进度缓存（如果有的话）
        if (dataHelper.clearProgressCache) {
          dataHelper.clearProgressCache();
        }
        
      } else {
        // 保存失败，但不影响用户体验
        console.error("[ReviewPage] 学习记录保存失败:", result);
        wx.showToast({ 
          title: '复习完成！（记录保存失败）', 
          icon: 'none',
          duration: 2000
        });
        this.setData({ reviewCompleted: true });
      }
      
    } catch (error) {
      console.error("[ReviewPage] 处理复习完成时发生错误:", error);
      wx.showToast({ 
        title: error.message || '保存失败，请重试', 
        icon: 'none',
        duration: 2000
      });
      
      // 即使保存失败，也标记为完成，避免用户重复操作
      this.setData({ reviewCompleted: true });
      
    } finally {
      this.setData({ isSubmitting: false });
    }
  },

  /**
   * 小测验 - 处理查看历史结果详情
   */
  async handleViewQuizDetailResult(e) { 
    const { id } = e.detail; // 这个 id 是 learning_records 的 _id
    if (!id) {
      wx.showToast({ title: '无法查看详情，缺少记录ID', icon: 'none' });
      return;
    }
    wx.showLoading({ title: '加载详情...' });
    try {
        // 调用 dataHelper 获取详情
        const recordDetail = await dataHelper.getQuizRecordDetail(id);
        if (recordDetail) {
            const quizReviewComponent = this.selectComponent('#quiz-review');
            if (quizReviewComponent && typeof quizReviewComponent.setHistoryDetail === 'function') {
              quizReviewComponent.setHistoryDetail(recordDetail); // 假设 recordDetail 结构已符合组件预期
            } else {
               console.error("[ReviewPage] 找不到 quiz-review 组件或其 setHistoryDetail 方法");
               throw new Error('组件加载失败');
            }
        } else {
            throw new Error('获取测验详情失败或记录不存在');
        }
    } catch (error) {
        console.error("[ReviewPage] 加载测验详情失败:", error);
        wx.showToast({ title: `加载详情失败: ${error.message || '请重试'}`, icon: 'none' });
    } finally {
        wx.hideLoading();
    }
  },

  /**
   * 加载历史测验记录
   */
  async loadQuizHistory() {
    this.setData({ isHistoryLoading: true });
    try {
      // 调用 dataHelper 获取历史记录
      const historyList = await dataHelper.getQuizHistory({ contentType: 'quiz', brief: true, limit: 20 });
      this.setData({ historyQuizzes: historyList || [] });
    } catch (error) {
      console.error("[ReviewPage] 加载测验历史失败:", error);
      wx.showToast({ title: '加载历史失败', icon: 'none' });
    } finally {
      this.setData({ isHistoryLoading: false });
    }
  },
  
  /**
   * 音频处理
   */
  initAudioContext() {
    if (this.data.innerAudioContext) {
      this.data.innerAudioContext.destroy();
    }
    const innerAudioContext = wx.createInnerAudioContext();
    innerAudioContext.onEnded(() => { /* console.log('Audio ended'); */ });
    innerAudioContext.onError((res) => {
      console.error('Audio error:', res.errMsg, res.errCode);
      wx.showToast({ title: '音频播放错误', icon: 'none' });
    });
    this.setData({ innerAudioContext });
  },

  destroyAudioContext() {
    if (this.data.innerAudioContext) {
      this.data.innerAudioContext.destroy();
      this.setData({ innerAudioContext: null });
    }
  },

  async handleAudioPlay(e) {
    const audioUrl = e.detail.audioUrl; 
    if (!audioUrl) {
      wx.showToast({ title: '无音频链接', icon: 'none' });
      return;
    }
    if (!this.data.innerAudioContext) {
        this.initAudioContext(); 
    }
    // dataHelper 返回的 wordList 中的 audioUrl 应该已经是可直接播放的 HTTPS 链接
    const finalAudioUrl = audioUrl; 
    const audioCtx = this.data.innerAudioContext;
    try {
      audioCtx.stop();
      audioCtx.src = finalAudioUrl;
      audioCtx.play();
    } catch (err) {
      console.error('Error setting audio source or playing:', err);
      wx.showToast({ title: '播放失败', icon: 'none' });
    }
  },

  async rebuildSoeForPronunciationReview() {
    try {
      const pronReviewComp = this.selectComponent('#pronunciation-review');
      if (pronReviewComp && typeof pronReviewComp.getSoeComponentId === 'function') {
        const componentId = pronReviewComp.getSoeComponentId();
        const authCallback = pronReviewComp.getSoeAuthCallback();
        if (componentId && authCallback) {
          console.log(`[ReviewPage] Rebuilding SOE for pronunciation-review: ${componentId}`);
          const newManager = await soeManager.forceRebuildComponent(componentId, authCallback);
          if (typeof pronReviewComp.updateSoeManager === 'function') {
            pronReviewComp.updateSoeManager(newManager);
          }
        } else {
          console.warn('[ReviewPage] pronReviewComp missing getSoeComponentId or getSoeAuthCallback');
        }
      } else {
        console.log('[ReviewPage] pronReviewComp not found or not ready in onShow for SOE rebuild.');
      }
    } catch (error) {
      console.error('[ReviewPage] Error rebuilding SOE for pronunciation-review:', error);
      wx.showToast({ title: '评测服务更新失败', icon: 'none' });
    }
  },

  cleanupSoeForPronunciationReview() {
    try {
      const pronReviewComp = this.selectComponent('#pronunciation-review');
      if (pronReviewComp && typeof pronReviewComp.getSoeComponentId === 'function') {
        const componentId = pronReviewComp.getSoeComponentId();
        if (componentId) {
          console.log(`[ReviewPage] Cleaning up SOE for pronunciation-review: ${componentId}`);
          soeManager.cleanupComponent(componentId);
          if (typeof pronReviewComp.updateSoeManager === 'function') {
            pronReviewComp.updateSoeManager(null); // 通知组件 manager 已被清理
          }
        }
      }
    } catch (error) {
      console.error('[ReviewPage] Error cleaning up SOE for pronunciation-review:', error);
    }
  },

  // --- 旧方法移除区域 ---
  // initReviewData, getReviewItemById, getWordsByPhonicsIds (page-level one),
  // updateReviewItemStatus, saveReviewStatus, loadReviewStatus, getWordsForReviewItem
  // 均已通过新的逻辑结构替代或移除
})