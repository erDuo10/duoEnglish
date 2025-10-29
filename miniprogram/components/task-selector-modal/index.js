const cacheHelper = require('../../utils/cacheHelper.js');
const dataHelper = require('../../utils/dataHelper.js'); // + 引入 dataHelper

Component({
  properties: {
    allDayPlanItems: {
      type: Array,
      value: [],
      observer: function(newVal) {
        if (newVal && newVal.length > 0 && this.data.userProgress) {
          this._initModal();
        }
      }
    },
    userProgress: {
      type: Object,
      value: null,
      observer: function(newVal) {
        if (newVal && this.properties.allDayPlanItems && this.properties.allDayPlanItems.length > 0) {
          this._initModal();
        }
      }
    },
    totalStudyDays: {
      type: Number,
      value: 28
    },
    activePracticeType: { // 练习页当前的练习类型: 'phonics' 或 'story'
      type: String,
      value: '' 
    }
  },

  data: {
    selectedDayInModal: null,
    displayDayDetailsForTop: null,
    topDisplayData: {
      type: '', // 'phonics', 'story', 或 'message'
      message: '',
      phonicsRules: [], // 存储多个拼读规则对象 { title, rule (可选的详细描述) }
      storyTitle: '',
      exampleWords: [], // 存储示例单词字符串数组
      currentDayDisplay: ''
    },
    isLoadingTopDetails: false,
    gridDaysMatrix: [],
  },

  lifetimes: {
    attached() {
      if (this.properties.allDayPlanItems && this.properties.allDayPlanItems.length > 0 && this.properties.userProgress) {
        this._initModal();
      }
    }
  },

  methods: {
    _initModal() {
      if (!this.properties.userProgress || !this.properties.allDayPlanItems || this.properties.allDayPlanItems.length === 0) {
        console.warn("[TaskSelectorModal] 初始化失败：userProgress 或 allDayPlanItems 不可用");
        const matrix = this._generateGridDaysMatrix(); // 即使数据不完整，也尝试生成网格结构
        // 尝试设置一个默认显示日，如果 userProgress 不可用，则 completed_days 也无法获取，按需求默认为1
        const defaultDisplayDay = (matrix.length > 0 && matrix[0].length > 0 && matrix[0][0].dayNum > 0 ? matrix[0][0].dayNum : 1);
        
        if(defaultDisplayDay > 0){ 
            this.setData({
                selectedDayInModal: defaultDisplayDay, 
                displayDayDetailsForTop: defaultDisplayDay, 
                gridDaysMatrix: matrix,
                topDisplayData: {
                  ...this.data.topDisplayData,
                  currentDayDisplay: `第 ${defaultDisplayDay} 天`,
                  phonicsDisplayItems: [],
                  storyTitle: ''
                },
                isLoadingTopDetails: true 
            });
            this._loadTopDisplayData(defaultDisplayDay);
        }
        return;
      }

      // 根据 completed_days 计算默认选中的天数
      const completedDays = this.properties.userProgress.completed_days || [];
      const maxCompletedDay = completedDays.length > 0 ? Math.max(...completedDays) : 0;
      // 需求7: "获取 completed_days 中最大数字 来显示默认... completed_days 为空时 默认 选 1"
      const dayToInitializeWith = maxCompletedDay === 0 ? 1 : maxCompletedDay;

      this.setData({
        selectedDayInModal: dayToInitializeWith,
        displayDayDetailsForTop: dayToInitializeWith,
        gridDaysMatrix: this._generateGridDaysMatrix(), // 网格生成逻辑会使用新的 completed_days 判断
        topDisplayData: {
            ...this.data.topDisplayData,
            currentDayDisplay: `第 ${dayToInitializeWith} 天`,
            phonicsDisplayItems: [],
            storyTitle: ''
        },
        isLoadingTopDetails: true 
      });
      this._loadTopDisplayData(dayToInitializeWith);
    },

    _generateGridDaysMatrix() {
      const { totalStudyDays, userProgress, allDayPlanItems } = this.properties;
      const daysArray = [];
      
      const completedDays = userProgress ? userProgress.completed_days || [] : [];
      const maxCompletedDay = completedDays.length > 0 ? Math.max(...completedDays) : 0;
      // 用户下一个可以学习的天是已完成的最大天数 + 1
      // 这将作为模态框中"当前可学习"的参照天
      const effectiveCurrentDayForModal = maxCompletedDay + 1;

      for (let i = 1; i <= totalStudyDays; i++) {
        let statusClass = 'locked'; // 默认是锁定状态
        let isClickable = false;    // 默认不可点击
        
        const planItemExists = allDayPlanItems.some(p => p.day === i);

        if (planItemExists) {
          // 只有在 effectiveCurrentDayForModal 及之前的天数才可能被点击
          if (i <= effectiveCurrentDayForModal) {
            isClickable = true; // 允许点击
            if (completedDays.includes(i)) {
              statusClass = 'completed'; // 已完成
            } else if (i === effectiveCurrentDayForModal) {
              statusClass = 'current-learning'; // 当前可学习（即下一个未完成的）
            } else { // i < effectiveCurrentDayForModal && !completedDays.includes(i)
              statusClass = 'past-uncompleted'; // 过去未完成的（理论上，如果严格按顺序则不常见）
            }
          } else {
            // i > effectiveCurrentDayForModal，这些是未来尚未解锁的天数
            statusClass = 'locked';
            isClickable = false;
          }
        } else {
           statusClass = 'no-plan'; // 当天没有计划
           isClickable = false;   // 没有计划的不可点击
        }
        
        daysArray.push({
          dayNum: i,
          statusClass: statusClass,
          isClickable: isClickable
        });
      }

      const matrix = [];
      const daysPerRow = 7;
      for (let i = 0; i < daysArray.length; i += daysPerRow) {
        matrix.push(daysArray.slice(i, i + daysPerRow));
      }
      if (matrix.length > 0) {
          const lastRow = matrix[matrix.length -1];
          while(lastRow.length < daysPerRow) {
              lastRow.push({ dayNum: 0, statusClass: 'empty', isClickable: false }); 
          }
      }
      return matrix;
    },

    _findPlanItemByDay(dayNum) {
      if (!this.properties.allDayPlanItems) return null;
      return this.properties.allDayPlanItems.find(item => item.day === dayNum);
    },

    async _loadTopDisplayData(dayNum) {
      // isLoadingTopDetails 和 topDisplayData.currentDayDisplay 应该在调用此函数前设置好
      // this.setData({ isLoadingTopDetails: true }); // 这行可以移除或保留，但关键是 currentDayDisplay

      // 创建 newTopDisplayData 时，确保 currentDayDisplay 是从 this.data 读取的，或者仍然用 dayNum
      // 为了清晰，这里我们继续使用传入的 dayNum 来构造业务数据对象，但显示的 loading text 依赖 setData 的时机
      const newTopDisplayData = {
        type: '', 
        message: '',
        phonicsDisplayItems: [], 
        storyTitle: '',
        currentDayDisplay: `第 ${dayNum} 天` // 这个字段用于最终内容展示，不是loading提示
      };

      const planItem = this._findPlanItemByDay(dayNum);
      if (!planItem || !planItem.tasks || planItem.tasks.length === 0) {
        newTopDisplayData.type = 'message';
        newTopDisplayData.message = '当天暂无练习安排';
        this.setData({ topDisplayData: newTopDisplayData, isLoadingTopDetails: false });
        return;
      }

      const activeTypeContext = this.properties.activePracticeType;
      console.log(`[TaskSelectorModal] _loadTopDisplayData for day ${dayNum}, activePracticeType: ${activeTypeContext}`);

      try {
        // 如果上下文是 'phonics' (来自练习页或复习页的单词/发音 Tab)
        // 或者上下文是 'quiz_review_context' (来自复习页的小测验 Tab)
        // 则加载拼读规则和示例单词
        if (activeTypeContext === 'phonics' || activeTypeContext === 'quiz_review_context') {
          const phonicsTasks = planItem.tasks.filter(t => t.type === 'phonics' && t.content_ids && t.content_ids.length > 0);
          if (phonicsTasks.length > 0) {
            newTopDisplayData.type = 'phonics'; // 复用 'phonics' 类型以便 WXML 显示
            let allPhonicsRuleIdsForDay = [];
            phonicsTasks.forEach(task => {
              allPhonicsRuleIdsForDay = allPhonicsRuleIdsForDay.concat(task.content_ids);
            });
            allPhonicsRuleIdsForDay = [...new Set(allPhonicsRuleIdsForDay)].sort();

            if (allPhonicsRuleIdsForDay.length > 0) {
              // console.log(`[TaskSelectorModal] Fetching phonics details and words in parallel for rule IDs: ${allPhonicsRuleIdsForDay.join(',')}`);
              
              const [phonicsRuleDetailsList, allWordsForDayRulesInitial] = await Promise.all([
                dataHelper.getPhonicsContent(allPhonicsRuleIdsForDay),
                //  对于弹窗预览，不需要太多单词，5-10个作为示例即可
                dataHelper.getWordsByPhonicsRuleIds(allPhonicsRuleIdsForDay, { limit: 100 }) 
              ]);

              const processedPhonicsItems = [];
              if (phonicsRuleDetailsList && phonicsRuleDetailsList.length > 0) {
                const wordsByRuleIdMap = new Map();
                if (allWordsForDayRulesInitial && allWordsForDayRulesInitial.length > 0) {
                  allWordsForDayRulesInitial.forEach(word => {
                    if (!wordsByRuleIdMap.has(word.phonics_rule_id)) {
                      wordsByRuleIdMap.set(word.phonics_rule_id, []);
                    }
                    // 控制每个规则下显示的示例单词数量，例如最多3-5个
                    if (wordsByRuleIdMap.get(word.phonics_rule_id).length < 5) { //  调整数量上限
                      wordsByRuleIdMap.get(word.phonics_rule_id).push(word.word);
                    }
                  });
                }

                phonicsRuleDetailsList.forEach(rule => {
                  const ruleTitle = `${rule.letter || ''} ${rule.phonetic || ''}`;
                  const wordsForThisRule = wordsByRuleIdMap.get(rule.id) || [];
                  // 只有当规则标题有效，或者该规则下有单词时，才显示该规则项
                  if (ruleTitle.trim() !== '' || wordsForThisRule.length > 0) {
                    processedPhonicsItems.push({
                        id: rule.id, 
                        title: ruleTitle.trim() || '(规则无标题)', // 提供一个回退标题
                        words: wordsForThisRule
                    });
                  }
                });
                newTopDisplayData.phonicsDisplayItems = processedPhonicsItems;
              } else {
                // console.warn(`[TaskSelectorModal] Failed to fetch phonics details or empty list for IDs: ${allPhonicsRuleIdsForDay.join(',')}`);
              }
              
              // 如果最终没有处理出任何可显示的拼读项
              if (newTopDisplayData.phonicsDisplayItems.length === 0) {
                newTopDisplayData.type = 'message';
                newTopDisplayData.message = activeTypeContext === 'quiz_review_context' 
                                              ? '当天关联的拼读内容或示例单词未能加载。' 
                                              : '当天无拼读内容或示例单词。';
              }
            } else {
              newTopDisplayData.type = 'message';
              newTopDisplayData.message = '当天任务未找到关联的拼读规则ID。';
            }
          } else {
            newTopDisplayData.type = 'message';
            newTopDisplayData.message = activeTypeContext === 'quiz_review_context'
                                          ? '当天任务不含拼读类型，无法预览测验相关内容。'
                                          : '当天无拼读任务。';
          }
        } else if (activeTypeContext === 'story') {
          const storyTasks = planItem.tasks.filter(t => t.type === 'story' && t.content_ids && t.content_ids.length > 0);
          if (storyTasks.length > 0) {
            newTopDisplayData.type = 'story';
            const storyId = storyTasks[0].content_ids[0];
            
            // 使用 dataHelper.getStoriesContent
            // dataHelper 内部会处理缓存和云文件链接转换
            console.log(`[TaskSelectorModal] Fetching story details via dataHelper for ID: ${storyId}`);
            const storiesList = await dataHelper.getStoriesContent([storyId]); // dataHelper.getStoriesContent 需要 id 数组

            if (storiesList && storiesList.length > 0) {
              const storyDetails = storiesList[0];
              newTopDisplayData.storyTitle = storyDetails.title || '故事标题加载失败';
            } else {
              console.warn(`[TaskSelectorModal] Failed to fetch story details via dataHelper or empty list for ID: ${storyId}`);
              newTopDisplayData.storyTitle = '故事信息加载失败';
              newTopDisplayData.type = 'message';
              newTopDisplayData.message = '无法加载故事信息';
            }
          } else { 
            newTopDisplayData.type = 'message';
            newTopDisplayData.message = '当天无故事任务';
          }
        } else { 
          newTopDisplayData.type = 'message';
          newTopDisplayData.message = `请先在练习页选择练习类型 (${activeTypeContext}无效)`;
          console.warn(`[TaskSelectorModal] Invalid or missing activePracticeType: ${activeTypeContext}`);
        }
        this.setData({ topDisplayData: newTopDisplayData, isLoadingTopDetails: false });
      } catch (error) {
        console.error(`[TaskSelectorModal] Error loading top display data for day ${dayNum}, context ${activeTypeContext}:`, error);
        this.setData({
          topDisplayData: {
            type: 'message',
            message: '预览信息加载失败，请重试。', // 调整错误提示
            currentDayDisplay: `第 ${dayNum} 天`, // 保持当前天的显示
            phonicsDisplayItems: [], // 清空可能存在的旧数据
            storyTitle: '' // 清空可能存在的旧数据
          },
          isLoadingTopDetails: false
        });
      }
    },

    handleMaskTap() {
      this.triggerEvent('cancel');
    },

    handleContentTap() {
      // 阻止内容区域点击事件冒泡
    },

    handleDayCellClick(e) {
      const day = parseInt(e.currentTarget.dataset.day);
      if (!day) return;
      console.log('[TaskSelectorModal] Clicked day:', day);

      let clickedDayInfo = null;
      for (const week of this.data.gridDaysMatrix) {
          const found = week.find(d => d.dayNum === day);
          if (found) {
              clickedDayInfo = found;
              break;
          }
      }

      if (clickedDayInfo && clickedDayInfo.isClickable) {
        // ++ 在调用 _loadTopDisplayData 之前，先设置好相关的状态，特别是 topDisplayData.currentDayDisplay 和 isLoadingTopDetails
        this.setData({
          selectedDayInModal: day,
          displayDayDetailsForTop: day, 
          topDisplayData: {
            ...this.data.topDisplayData, // 保留可能存在的旧的 message 或其他非内容字段
            currentDayDisplay: `第 ${day} 天`, // 确保 loading 文本正确
            phonicsDisplayItems: [], // 清空上一次的内容
            storyTitle: '' // 清空上一次的内容
          },
          isLoadingTopDetails: true // 进入加载状态
        });
        this._loadTopDisplayData(day); // 传入实际要加载的天数
      } else {
        // wx.showToast({ title: '该日期不可选', icon: 'none', duration: 1000 });
      }
    },

    handleCancel() {
      this.triggerEvent('cancel');
    },

    handleConfirm() {
      const { selectedDayInModal } = this.data;
      if (selectedDayInModal === null) {
        wx.showToast({ title: '请先选择一个练习天', icon: 'none' });
        return;
      }
      const selectedPlanItem = this._findPlanItemByDay(selectedDayInModal);

      if (selectedPlanItem) {
        // 确认前再次校验可点击性，以防万一状态不同步 (理论上 isClickable 在 handleDayCellClick 已处理)
        let dayInfoFromGrid = null;
        for (const week of this.data.gridDaysMatrix) {
            const found = week.find(d => d.dayNum === selectedDayInModal);
            if (found) {
                dayInfoFromGrid = found;
                break;
            }
        }
        if (dayInfoFromGrid && !dayInfoFromGrid.isClickable) {
            wx.showToast({ title: '所选日期当前不可练习', icon: 'none' });
            return;
        }

        this.triggerEvent('confirm', { selectedPlanItem: selectedPlanItem });
      } else {
        wx.showToast({ title: '选择的任务无效或当天无计划', icon: 'none' });
      }
    }
  }
})