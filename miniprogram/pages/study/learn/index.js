const app = getApp();
const dataHelper = require('../../../utils/dataHelper.js'); // + 引入 dataHelper
const cloudHelper = require('../../../utils/cloudHelper.js'); // + 引入 cloudHelper
const cacheHelper = require('../../../utils/cacheHelper.js'); // + 引入 cacheHelper

Page({

    /**
     * 页面的初始数据
     */
    data: {
        isViewing: false, // 新增：是否为查看模式，默认为false (学习模式)
        currentTab: 0, // 0: 拼读规则, 1: 单词学习, 2: 故事阅读
        tabs: ['拼读规则', '单词学习', '故事阅读'],

        // 当天任务数据
        dailyTasks: null,

        // 学习内容数据
        phonicsRules: [],
        vocabularyWords: [],
        stories: [],

        // 拼读规则数据
        currentRuleIndex: 0,
        isLoadingPhonics: true,

        // 单词学习数据
        currentWordIndex: 0,
        isLoadingWords: true,

        // 故事阅读数据
        currentStoryIndex: 0,
        isLoadingStories: true,

        // 学习进度
        learningProgress: {
            currentPhase: 0, // 0: 拼读规则, 1: 单词学习, 2: 故事阅读
            completed: false
        },

        // 学习记录
        learningRecord: {
            startTime: null,
            endTime: null,
            duration: 0
        },
        currentAudioSrc: '', // 添加当前音频源
        currentLearningPlanItemId: null, // 当前学习计划项id
        currentLearningPlanId: null, // 当前学习计划id
        currentDayNumber: 1, // 当前学习的是计划中的第几天，从options.day获取
        audioPlayerComponent: null, // To store the audio player component instance
        defaultShareImageUrl: '/images/share_default_learn.png' // 新增：默认分享图片路径
    },

    /**
     * 生命周期函数--监听页面加载
     */
    async onLoad(options) {
        console.time('PageLoad_LearnIndex_OnLoad');
        
        // 确保云环境初始化完成
        const cloudReady = await app.cloudReadyPromise;
        if (!cloudReady) {
            console.error('[LearnPage] 云环境初始化失败，页面加载流程中止。');
            wx.showToast({
                title: '网络初始化失败',
                icon: 'none',
                duration: 3000
            });
            // 可以选择直接返回或显示错误页面
            return;
        }

        // 确保开启了分享到朋友圈的功能
        wx.showShareMenu({
            withShareTicket: true,
            menus: ['shareAppMessage', 'shareTimeline']
        });
        try {
            // 记录学习开始时间
            this.startLearningTimer();

            // 获取传入的日期参数
            const day = parseInt(options.day) || 1;
            console.log(`[LearnPage] Loading for day: ${day}`);
            this.setData({currentDayNumber: day}); // 保存当前天序号


            // 新增：获取并设置查看模式状态
            let isViewingMode = options.isViewing === 'true'; // 页面参数通常是字符串
            this.setData({isViewing: isViewingMode});
            console.log(`[LearnPage] Initial Mode: ${isViewingMode ? 'Viewing' : 'Learning'}`);


            // 检查用户信息和学习计划ID
            let userInfo = app.globalData.userInfo;
            if (!userInfo || !userInfo.learning_plan_id) {
                // 尝试从 dataHelper 获取用户信息（dataHelper会先查缓存）
                console.log('[LearnPage] UserInfo not in globalData or no planId, attempting to load via dataHelper...');
                userInfo = await dataHelper.getUserInfo(); // dataHelper 会更新 app.globalData.userInfo
            }

            let planIdToUse = userInfo?.learning_plan_id;

            // 如果仍然没有 planId (例如新用户通过分享链接进入)，则使用默认计划并强制进入查看模式
            if (!planIdToUse) {
                console.warn('[LearnPage] No learning plan found. Using default plan "plan_28days_001" for viewing mode.');
                planIdToUse = "plan_28days_001"; // 设置默认的计划ID
                isViewingMode = true; // 强制设为查看模式
            }

            // 统一更新 planId 和查看模式状态
            this.setData({ 
                currentLearningPlanId: planIdToUse,
                isViewing: isViewingMode 
            }); 
            
            console.log(`[LearnPage] Final Mode: ${this.data.isViewing ? 'Viewing' : 'Learning'}`);
            console.log(`[LearnPage] Using planId: ${this.data.currentLearningPlanId}`);

            // 先获取当天任务数据
            console.time('LoadTime_DailyTasks_with_DataHelper');
            await this.loadDailyTasks(day);
            console.timeEnd('LoadTime_DailyTasks_with_DataHelper');
            console.log('[LearnPage] Daily tasks loaded:', JSON.stringify(this.data.dailyTasks));

            // 根据任务数据加载具体内容
            console.time('LoadTime_LearningContent_Total');
            await this.loadLearningContent();
            console.timeEnd('LoadTime_LearningContent_Total');

            // 处理其他参数
            if (options.initialTab) {
                const tabIndex = parseInt(options.initialTab);
                if (!isNaN(tabIndex) && tabIndex >= 0 && tabIndex <= 2) {
                    this.setData({currentTab: tabIndex});
                }
            }
        } catch (error) {
            console.error('页面初始化失败:', error);
            wx.showToast({
                title: error.message || '加载失败，请重试',
                icon: 'none'
            });
        } finally {
            console.timeEnd('PageLoad_LearnIndex_OnLoad');
        }
    },

    async loadDailyTasks(day) {
        try {
            const planId = this.data.currentLearningPlanId || app.globalData?.userInfo?.learning_plan_id;
            if (!planId) {
                throw new Error('未找到学习计划ID，请先选择学习计划');
            }

            // 使用 dataHelper.getDailyTasks
            console.time(`DataHelper_GetDailyTask_Day${day}`);
            const result = await dataHelper.getDailyTasks(planId, day);
            console.timeEnd(`DataHelper_GetDailyTask_Day${day}`);
            console.log(`[LearnPage] dataHelper.getDailyTasks_Day${day} result:`, result);

            if (result && result.tasks) { // dataHelper 返回的 result 直接是 { tasks, planItemId, originalData }
                // 过滤和排序逻辑通常在 dataHelper 的 processFn 中完成，但如果需要额外处理，可以在这里
                // 假设 dataHelper.getDailyTasks 返回的 tasks 已经是按类型排序并过滤过的
                this.setData({
                    dailyTasks: result.tasks, 
                    currentLearningPlanItemId: result.planItemId 
                });
            } else {
                this.setData({
                    dailyTasks: [],
                    currentLearningPlanItemId: null 
                });
                console.warn(`[LearnPage] No tasks found or error fetching tasks for day ${day} using dataHelper. Result:`, result);
                // 不再抛出错误，允许页面继续加载其他可能的内容，或显示无任务状态
                // throw new Error(result?.message || '获取任务数据失败或任务为空 (dataHelper)');
            }
        } catch (error) {
            console.error('加载任务数据失败 (loadDailyTasks):', error);
            this.setData({dailyTasks: [], currentLearningPlanItemId: null}); 
            wx.showToast({
                title: error.message || '加载任务失败',
                icon: 'none'
            });
            // throw error; // 决定是否向上抛出，如果后续逻辑强依赖此数据则应抛出
        }
    },

    /**
     * 根据任务数据加载学习内容
     */
    async loadLearningContent() {
        if (!this.data.dailyTasks || this.data.dailyTasks.length === 0) {
            console.log('[LearnPage] No daily tasks available or dailyTasks is empty, skipping learning content load.');
            this.setData({ // Ensure loading states are false if no tasks
                isLoadingPhonics: false,
                isLoadingWords: false,
                isLoadingStories: false,
                phonicsRules: [],
                vocabularyWords: [],
                stories: []
            });
            return;
        }
        console.time('LoadTime_LearningContent_Execution');
        try {
            // 设置所有内容的加载状态
            this.setData({
                isLoadingPhonics: true,
                isLoadingWords: true,
                isLoadingStories: true
            });

            console.time('LoadTime_PhonicsContent');
            // 步骤1: 首先确保拼读规则加载完成，因为单词处理依赖它们来确定 phonicsRuleType
            await this.loadPhonicsContent();
            console.timeEnd('LoadTime_PhonicsContent');

            // 步骤2: 然后加载单词和故事内容。故事内容可以与单词内容并行加载（如果它们之间没有依赖）。
            // 如果单词和故事也没有相互依赖，可以并行；否则，按需调整。
            // 这里假设单词和故事可以并行。
            console.time('LoadTime_WordsAndStories_Parallel');
            await Promise.all([
                this.loadWordsContent(),
                this.loadStoriesContent()
            ]);
            console.timeEnd('LoadTime_WordsAndStories_Parallel');

        } catch (error) {
            console.error('加载学习内容失败:', error);
            // 出错时也要更新加载状态
            this.setData({
                isLoadingPhonics: false,
                isLoadingWords: false,
                isLoadingStories: false
            });
            throw error;
        } finally {
            console.timeEnd('LoadTime_LearningContent_Execution');
        }
    },

    /**
     * 加载拼读规则内容
     */
    async loadPhonicsContent() {
        try {
            const phonicsTask = this.data.dailyTasks?.find(task => task.task_type === 'phonics');
            console.log('[LearnPage] Phonics task found:', phonicsTask);
            if (!phonicsTask || !phonicsTask.content_ids?.length) {
                console.log('[LearnPage] No phonics task or no content_ids for phonics.');
                this.setData({ phonicsRules: [], isLoadingPhonics: false });
                return;
            }

            // 使用 dataHelper.getPhonicsContent
            console.log(`[LearnPage] Fetching phonics from dataHelper with ids: ${phonicsTask.content_ids.join(', ')}`);
            console.time('DataHelper_GetPhonicsContent');
            const phonicsRules = await dataHelper.getPhonicsContent(phonicsTask.content_ids);
            console.timeEnd('DataHelper_GetPhonicsContent');
            console.log('[LearnPage] DataHelper_GetPhonicsContent result:', phonicsRules);

            if (phonicsRules && phonicsRules.length > 0) {
                // dataHelper.getPhonicsContent 内部已经处理了对象映射和媒体链接
                this.setData({
                    phonicsRules,
                    isLoadingPhonics: false
                });
            } else {
                // 如果 phonicsRules 是空数组，也认为是成功获取但无内容
                this.setData({ phonicsRules: [], isLoadingPhonics: false });
                console.warn('[LearnPage] No phonics rules returned by dataHelper or result is empty.');
                // throw new Error('获取拼读规则失败 (dataHelper)'); // 可选：如果业务要求必须有内容
            }
        } catch (error) {
            console.error('加载拼读规则失败 (loadPhonicsContent):', error);
            this.setData({isLoadingPhonics: false, phonicsRules: [] }); // 出错时确保状态正确
            // throw error; // 可选
        }
    },

    /**
     * 加载单词内容
     */
    async loadWordsContent() {
        try {
            // 单词内容的 content_ids 可能来自 wordTask 或 phonicsTask
            const wordTask = this.data.dailyTasks?.find(task => task.task_type === 'words');
            const phonicsTaskForWordAssociation = this.data.dailyTasks?.find(task => task.task_type === 'phonics');

            let contentIdsForWords = [];
            let idType = ''; // 用于日志记录

            if (wordTask && wordTask.content_ids?.length) {
                contentIdsForWords = wordTask.content_ids;
                idType = 'word_task_content_ids';
            } else if (phonicsTaskForWordAssociation && phonicsTaskForWordAssociation.content_ids?.length) {
                // 如果单词任务没有直接指定 content_ids，则尝试使用拼读任务的 content_ids (假定这些是 phonics_rule_ids)
                contentIdsForWords = phonicsTaskForWordAssociation.content_ids;
                idType = 'phonics_rule_ids_from_phonics_task';
            }

            console.log('[LearnPage] Explicit Word task object found:', wordTask);
            console.log('[LearnPage] Phonics task object for word association:', phonicsTaskForWordAssociation);
            console.log('[LearnPage] Final Content IDs for loading words:', contentIdsForWords, `(source type: ${idType})`);

            if (!contentIdsForWords || contentIdsForWords.length === 0) {
                console.log('[LearnPage] No content_ids determined for words.');
                this.setData({ vocabularyWords: [], isLoadingWords: false });
                return;
            }
            
            // 假设 contentIdsForWords 此时是 phonics_rule_ids
            console.log(`[LearnPage] Fetching words from dataHelper with ${idType}: ${contentIdsForWords.join(', ')}`);
            console.time('DataHelper_GetWords');
            // 传递 options 对象，例如 { limit: 20 } 如果需要限制数量
            const vocabularyWords = await dataHelper.getWordsByPhonicsRuleIds(contentIdsForWords, { limit: 100 });
            console.timeEnd('DataHelper_GetWords');
            console.log('[LearnPage] DataHelper_GetWords result:', vocabularyWords);

            if (vocabularyWords && vocabularyWords.length >= 0) { // 允许空数组表示无关联单词
                app.globalData.vocabularyWords = vocabularyWords; // 更新全局词汇表 (如果其他地方用)
                this.setData({
                    vocabularyWords: vocabularyWords,
                    isLoadingWords: false
                });
            } else {
                this.setData({ vocabularyWords: [], isLoadingWords: false });
                console.warn('[LearnPage] No vocabulary words returned by dataHelper or result is invalid.');
                // throw new Error('获取单词数据失败 (dataHelper)'); // 可选
            }
        } catch (error) {
            console.error('加载单词失败 (loadWordsContent):', error);
            this.setData({isLoadingWords: false, vocabularyWords: []});
            // throw error; // 可选
        }
    },

    /**
     * 加载故事内容
     */
    async loadStoriesContent() {
        try {
            const storyTask = this.data.dailyTasks?.find(task => task.task_type === 'story');
            console.log('[LearnPage] Story task found:', storyTask);
            if (!storyTask || !storyTask.content_ids?.length) {
                console.log('[LearnPage] No story task or no content_ids for stories.');
                this.setData({ stories: [], isLoadingStories: false });
                return;
            }

            // 使用 dataHelper.getStoriesContent
            console.log(`[LearnPage] Fetching stories from dataHelper with ids: ${storyTask.content_ids.join(', ')}`);
            console.time('DataHelper_GetStoriesContent');
            const stories = await dataHelper.getStoriesContent(storyTask.content_ids);
            console.timeEnd('DataHelper_GetStoriesContent');
            console.log('[LearnPage] DataHelper_GetStoriesContent result:', stories);

            if (stories && stories.length >= 0) { // 允许空数组
                // dataHelper.getStoriesContent 内部已处理媒体链接、分段和对象映射
                this.setData({
                    stories: stories,
                    isLoadingStories: false
                });
            } else {
                this.setData({ stories: [], isLoadingStories: false });
                console.warn('[LearnPage] No stories returned by dataHelper or result is invalid.');
                // throw new Error('获取故事数据失败 (dataHelper)'); // 可选
            }
        } catch (error) {
            console.error('加载故事失败 (loadStoriesContent):', error);
            this.setData({isLoadingStories: false, stories: []});
            // throw error; // 可选
        }
    },

    /**
     * 开始计时学习时长
     */
    startLearningTimer() {
        const startTime = new Date();
        this.setData({
            learningRecord: {
                ...this.data.learningRecord,
                startTime
            }
        });

        // 清除可能存在的旧计时器
        if (this.learningTimerId) {
            clearInterval(this.learningTimerId);
        }

        // 启动定时器，每60秒更新一次学习时长
        this.learningTimerId = setInterval(() => {
            const currentTime = new Date();
            const durationSeconds = Math.floor((currentTime - this.data.learningRecord.startTime) / 1000);

            this.setData({
                learningRecord: {
                    ...this.data.learningRecord,
                    endTime: currentTime,
                    duration: durationSeconds
                }
            });
        }, 60000); // 每分钟更新一次
    },

    /**
     * 停止学习计时器
     */
    stopLearningTimer() {
        if (this.learningTimerId) {
            clearInterval(this.learningTimerId);

            // 更新最终时长
            const endTime = new Date();
            const durationSeconds = Math.floor((endTime - this.data.learningRecord.startTime) / 1000);

            this.setData({
                learningRecord: {
                    ...this.data.learningRecord,
                    endTime,
                    duration: durationSeconds
                }
            });
        }
    },

    /**
     * 保存学习记录
     * @returns {Promise<Object>} 返回一个包含 code 和可选 data/message 的对象
     */
    async saveUserLearningRecord() { // 移除了参数，因为所需信息已在 this.data 中
        this.stopLearningTimer(); // 先停止计时，计算最终时长

        const recordData = {
            contentType: 'learn', // 学习记录的类型固定为 'learn'
            contentId: this.data.currentLearningPlanItemId, // 使用每日计划项ID作为内容ID
            learningType: 'learn', // 保持 'learn'
            planId: this.data.currentLearningPlanId || app.globalData?.userInfo?.learning_plan_id, // 优先使用 data 中已设置的
            planItemId: this.data.currentLearningPlanItemId, // 使用每日计划项ID作为内容ID
            duration: this.data.learningRecord.duration,
            dayCompleted: this.data.currentDayNumber, // 使用从 onLoad 传入并保存在 data 中的 currentDayNumber
            phonicsLearnedCount: this.data.phonicsRules.length, // 只统计已完成的
            wordsLearnedCount: this.data.vocabularyWords.length, // 只统计标记为 known 的
            storiesReadCount: this.data.stories.length, // 只统计已完成的
        };

        if (!recordData.contentId || typeof recordData.dayCompleted !== 'number' || !recordData.planId) {
            console.warn('无法保存学习记录：关键参数缺失 (contentId, dayCompleted, planId)。RecordData:', recordData);
            this.startLearningTimer(); // 重新开始计时，避免影响后续操作
            return { code: -1, message: '关键参数缺失，无法保存记录' };
        }

        console.log('[LearnPage] 准备保存学习记录:', recordData);

        try {
            // 调用记录保存云函数
            const res = await cloudHelper.recordApi.saveRecord(recordData);
            
            if (res && res.code === 0) {
                console.log('学习记录成功保存到服务器:', res);
                // 此处不需要重新开始计时，因为学习已完成
                return { code: 0, message: '记录保存成功', data: res.data };
            } else {
                console.warn('学习记录保存到服务器失败:', res);
                this.startLearningTimer(); // 保存失败，允许用户重试或继续，重新计时
                return { code: res ? res.code : -2, message: res ? res.message : '服务器保存记录失败' };
            }
        } catch (err) {
            console.error('调用保存学习记录云函数时发生异常:', err);
            this.startLearningTimer(); // 异常，重新计时
            return { code: -3, message: '保存记录时发生网络或执行异常' };
        }
    },

    /**
     * 完成学习按钮处理函数 (仅在学习模式下有效)
     */
    async handleComplete() { // 声明为 async 函数
        if (this.data.isViewing) {
            console.log('[LearnPage] 查看模式下，直接返回。');
            this.handleReturnToHome(); // 调用专用的返回方法
            return;
        }

        console.log('[LearnPage] 用户点击 "完成学习" for day:', this.data.currentDayNumber);
        wx.showLoading({ title: '正在保存进度...' });

        try {
            // 1. (可选) 更新本地UI状态，例如标记最后一个故事为完成
            if (this.data.currentTab === 2 && this.data.stories.length > 0) {
                const stories = [...this.data.stories]; // 创建副本进行修改
                if (stories[this.data.currentStoryIndex]) {
                     stories[this.data.currentStoryIndex].completed = true;
                     this.setData({ stories });
                }
            }
            this.setData({ // 标记整个学习流程完成
                learningProgress: { ...this.data.learningProgress, completed: true }
            });

            // 2. 调用云函数保存学习记录并更新服务器上的用户进度
            const saveResult = await this.saveUserLearningRecord();
            
            if (saveResult.code === 0) {
                console.log('[LearnPage] 学习记录已成功保存到服务器。');

                // 3. 【关键步骤】从服务器获取最新的用户信息，以更新全局状态
                console.log('[LearnPage] 正在从服务器获取最新的用户信息...');
                const latestUserInfo = await cloudHelper.userApi.initUserLearningInfo(); // 重新获取包含最新进度的用户信息
                
                if (latestUserInfo && latestUserInfo.progress) {
                    console.log('[LearnPage] 成功获取最新用户信息, progress:', JSON.stringify(latestUserInfo.progress));
                    // 更新 app.globalData.userInfo
                    // 确保保留 userInfo 中非 progress 的部分（如果有重要数据的话）
                    const currentGlobalUserInfo = app.globalData.userInfo || {};
                    app.globalData.userInfo = {
                        ...currentGlobalUserInfo, // 保留旧的全局用户数据中非 latestUserInfo 覆盖的部分
                        ...latestUserInfo,      // 用服务器返回的完整最新用户信息覆盖
                                                // 如果 latestUserInfo 只包含部分字段（如只有 openid 和 progress），
                                                // 确保这里的合并逻辑正确，通常后台应该返回完整的 User 对象结构
                    };
                    // 更新本地缓存
                    cacheHelper.setCache(cacheHelper.CACHE_KEYS.USER_INFO, app.globalData.userInfo);
                    console.log('[LearnPage] app.globalData.userInfo 已用最新进度更新。');
                } else {
                    console.warn('[LearnPage] 获取最新用户信息失败或数据不完整。全局状态可能未完全同步。');
                    // 即使获取最新用户信息失败，学习记录也可能已保存，用户仍可返回。
                    // 但后续页面的状态刷新可能依赖这个新信息。
                }
                
                wx.hideLoading();
                wx.showToast({
                    title: '恭喜完成学习！',
                    icon: 'success',
                    duration: 1500
                });

            } else {
                // saveUserLearningRecord 内部已处理 console.warn
                wx.hideLoading();
                wx.showToast({
                    title: saveResult.message || '进度保存失败，请稍后重试',
                    icon: 'none',
                    duration: 2500
                });
                // 注意：即使保存失败，我们仍然允许用户返回，避免卡在当前页面
            }

            // 停止计时器（saveUserLearningRecord内部已调用，此处是双重保险或根据实际情况调整）
            this.stopLearningTimer();

            // 延迟返回，让toast显示一会儿
            setTimeout(() => {
                wx.navigateBack();
            }, 1500);

        } catch (error) { // 捕获 handleComplete 流程中的其他未知错误
            wx.hideLoading();
            console.error('[LearnPage] handleComplete 执行过程中发生错误:', error);
            wx.showToast({
                title: '操作失败，请稍后重试',
                icon: 'none'
            });
        }
    },

    /**
     * 查看模式下的完成按钮处理函数 (仅返回)
     */
    handleReturnToHome() {
        console.log('[LearnPage] 查看模式：返回上一页。');
        this.stopLearningTimer(); // 卸载前也停止计时器
        wx.navigateBack();
    },

    /**
     * 切换标签页
     */
    switchTab(e) {
        const index = e.currentTarget.dataset.index;

        // 检查是否可以切换到下一个模块
        if (index > this.data.currentTab) {
            // 从拼读规则切换到单词学习
            if (this.data.currentTab === 0 && index === 1) {
                // 检查拼读规则是否完成
                if (this.data.phonicsRules.length > 0 && !this.data.phonicsRules[this.data.currentRuleIndex].completed) {
                    wx.showToast({
                        title: '请先完成拼读规则学习',
                        icon: 'none'
                    });
                    return;
                }
            }

            // 从单词学习切换到故事阅读
            if (this.data.currentTab === 1 && index === 2) {
                // 检查单词学习是否完成
                if (this.data.vocabularyWords.length > 0 && !this.data.vocabularyWords[this.data.currentWordIndex].known) {
                    wx.showToast({
                        title: '请先完成单词学习',
                        icon: 'none'
                    });
                    return;
                }
            }
        }

        this.setData({
            currentTab: index
        });
    },

    /**
     * 检查拼读规则是否完成
     */
    isPhonicsCompleted() {
        // 检查当前拼读规则是否已完成
        return this.data.phonicsRules[this.data.currentRuleIndex].completed;
    },

    /**
     * 检查单词学习是否完成
     */
    isVocabularyCompleted() {
        // 检查当前单词是否已标记为认识
        return this.data.vocabularyWords[this.data.currentWordIndex].known;
    },

    /**
     * 统一的上一步按钮处理函数
     */
    handlePrev() {
        switch (this.data.currentTab) {
            case 0: // 拼读规则
                this.handlePhonicsPrev();
                break;
            case 1: // 单词学习
                this.handleWordPrev();
                break;
            case 2: // 故事阅读
                this.handleStoryPrev();
                break;
        }
    },

    /**
     * 统一的下一步按钮处理函数
     */
    handleNext() {
        switch (this.data.currentTab) {
            case 0: // 拼读规则
                this.handlePhonicsNext();
                break;
            case 1: // 单词学习
                this.handleWordNext();
                break;
            case 2: // 故事阅读
                this.handleStoryNext();
                break;
        }
    },

    /**
     * 判断是否为最后一个故事
     */
    isLastStory() {
        return this.data.currentStoryIndex === this.data.stories.length - 1;
    },

    // 添加一个专门用于 WXML 调用的方法
    isLastStoryForWxml() {
        return this.data.currentStoryIndex === this.data.stories.length - 1;
    },

    /**
     * 判断上一步按钮是否禁用
     */
    isPrevDisabled() {
        switch (this.data.currentTab) {
            case 0: // 拼读规则
                return this.data.currentRuleIndex === 0;
            case 1: // 单词学习
                return this.data.currentWordIndex === 0;
            case 2: // 故事阅读
                return this.data.currentStoryIndex === 0;
            default:
                return true;
        }
    },

    /**
     * 判断下一步按钮是否禁用
     */
    isNextDisabled() {
        switch (this.data.currentTab) {
            case 0: // 拼读规则
                // 拼读规则不需要特别条件，总是可以点击下一步
                return false;
            case 1: // 单词学习
                // 单词学习需要标记为认识才能进入下一个
                return !this.data.vocabularyWords[this.data.currentWordIndex].known;
            case 2: // 故事阅读
                // 故事阅读不需要特别条件，总是可以点击下一步
                return false;
            default:
                return true;
        }
    },

    /**
     * 获取当前进度值（用于progress-bar组件）
     */
    getCurrentProgressValue() {
        switch (this.data.currentTab) {
            case 0:
                return this.data.currentRuleIndex + 1;
            case 1:
                return this.data.currentWordIndex + 1;
            case 2:
                return this.data.currentStoryIndex + 1;
            default:
                return 1;
        }
    },

    /**
     * 获取总进度值（用于progress-bar组件）
     */
    getTotalProgressValue() {
        switch (this.data.currentTab) {
            case 0:
                return this.data.phonicsRules.length;
            case 1:
                return this.data.vocabularyWords.length;
            case 2:
                return this.data.stories.length;
            default:
                return 1;
        }
    },

    /**
     * 获取当前进度文本
     */
    getProgressText() {
        switch (this.data.currentTab) {
            case 0:
                return '拼读规则';
            case 1:
                return '单词学习';
            case 2:
                return '故事阅读';
            default:
                return '';
        }
    },

    /**
     * 获取当前进度计数
     */
    getProgressCount() {
        switch (this.data.currentTab) {
            case 0:
                return `${this.data.currentRuleIndex + 1}/${this.data.phonicsRules.length}`;
            case 1:
                return `${this.data.currentWordIndex + 1}/${this.data.vocabularyWords.length}`;
            case 2:
                return `${this.data.currentStoryIndex + 1}/${this.data.stories.length}`;
            default:
                return '';
        }
    },

    /**
     * 获取当前进度百分比
     */
    getProgressPercentage() {
        switch (this.data.currentTab) {
            case 0:
                return ((this.data.currentRuleIndex + 1) / this.data.phonicsRules.length) * 100;
            case 1:
                return ((this.data.currentWordIndex + 1) / this.data.vocabularyWords.length) * 100;
            case 2:
                return ((this.data.currentStoryIndex + 1) / this.data.stories.length) * 100;
            default:
                return 0;
        }
    },

    /**
     * 处理拼读规则组件的下一步事件
     */
    handlePhonicsNext() {
        const currentRule = this.data.phonicsRules[this.data.currentRuleIndex];
        const nextIndex = this.data.currentRuleIndex + 1;
        if (nextIndex < this.data.phonicsRules.length) {
            // 标记当前规则为已完成
            const phonicsRules = this.data.phonicsRules;
            phonicsRules[this.data.currentRuleIndex].completed = true;

            this.setData({
                currentRuleIndex: nextIndex,
                phonicsRules
            });
        } else {
            // 所有拼读规则已完成，进入单词学习
            const phonicsRules = this.data.phonicsRules;
            phonicsRules[this.data.currentRuleIndex].completed = true;

            this.setData({
                phonicsRules,
                currentTab: 1 // 切换到单词学习
            });
        }

        // 新增：更新音频播放器的默认音源指向新的拼读规则
        const newDefaultAudioUrl = this.getDefaultAudioUrlForCurrentTab() || '';
        this.setData({ currentAudioSrc: newDefaultAudioUrl });
        const audioPlayer = this.data.audioPlayerComponent || this.selectComponent('#audioPlayer');
        if (audioPlayer) {
            audioPlayer.updateSrc(newDefaultAudioUrl, { playWhenReady: false });
        }
    },

    /**
     * 处理拼读规则组件的上一步事件
     */
    handlePhonicsPrev() {
        const prevIndex = this.data.currentRuleIndex - 1;
        if (prevIndex >= 0) {
            this.setData({
                currentRuleIndex: prevIndex
            });

            // 新增：更新音频播放器的默认音源指向新的拼读规则
            const newDefaultAudioUrl = this.getDefaultAudioUrlForCurrentTab() || '';
            this.setData({ currentAudioSrc: newDefaultAudioUrl });
            const audioPlayer = this.data.audioPlayerComponent || this.selectComponent('#audioPlayer');
            if (audioPlayer) {
                audioPlayer.updateSrc(newDefaultAudioUrl, { playWhenReady: false });
            }
        }
    },

    /**
     * 处理单词学习组件的下一步事件
     */
    handleWordNext() {
        const currentWord = this.data.vocabularyWords[this.data.currentWordIndex];
        const nextIndex = this.data.currentWordIndex + 1;
        if (nextIndex < this.data.vocabularyWords.length) {
            this.setData({
                currentWordIndex: nextIndex
            });
        } else {
            // 所有单词已学习完成，进入故事阅读
            this.setData({
                currentTab: 2
            });
        }

        // 新增：更新音频播放器的默认音源指向新的单词
        const newDefaultAudioUrl = this.getDefaultAudioUrlForCurrentTab() || '';
        this.setData({ currentAudioSrc: newDefaultAudioUrl });
        const audioPlayer = this.data.audioPlayerComponent || this.selectComponent('#audioPlayer');
        if (audioPlayer) {
            audioPlayer.updateSrc(newDefaultAudioUrl, { playWhenReady: false });
        }
    },

    /**
     * 处理单词学习组件的上一步事件
     */
    handleWordPrev() {
        const prevIndex = this.data.currentWordIndex - 1;
        if (prevIndex >= 0) {
            this.setData({
                currentWordIndex: prevIndex
            });
        } else {
            // 返回拼读规则
            this.setData({
                currentTab: 0,
                currentRuleIndex: this.data.phonicsRules.length > 0 ? this.data.phonicsRules.length - 1 : 0
            });
        }
        // 新增：更新音频播放器的默认音源指向新的单词或切换回的拼读规则
        const newDefaultAudioUrl = this.getDefaultAudioUrlForCurrentTab() || '';
        this.setData({ currentAudioSrc: newDefaultAudioUrl });
        const audioPlayer = this.data.audioPlayerComponent || this.selectComponent('#audioPlayer');
        if (audioPlayer) {
            audioPlayer.updateSrc(newDefaultAudioUrl, { playWhenReady: false });
        }
    },

    /**
     * 处理单词标记事件
     */
    handleWordMark(e) {
        const {known, index} = e.detail;

        // 更新单词状态
        const vocabularyWords = this.data.vocabularyWords;
        vocabularyWords[index].known = known;

        this.setData({
            vocabularyWords
        });

        // 如果标记为认识，自动进入下一个单词
        if (known) {
            setTimeout(() => {
                this.handleWordNext();
            }, 500);
        }
    },


    /**
     * 处理故事阅读组件的下一步事件
     */
    handleStoryNext() {
        const nextIndex = this.data.currentStoryIndex + 1;
        if (nextIndex < this.data.stories.length) {
            // 标记当前故事为已完成
            const stories = this.data.stories;
            stories[this.data.currentStoryIndex].completed = true;

            this.setData({
                currentStoryIndex: nextIndex,
                stories
            });
        } else {
            // 所有故事已完成
            const stories = this.data.stories;
            stories[this.data.currentStoryIndex].completed = true;

            this.setData({
                stories,
                learningProgress: {
                    ...this.data.learningProgress,
                    completed: true
                }
            });

            wx.showToast({
                title: '恭喜你完成了所有学习内容！',
                icon: 'success'
            });
        }
        // 新增：更新音频播放器的默认音源指向新的故事
        const newDefaultAudioUrl = this.getDefaultAudioUrlForCurrentTab() || '';
        this.setData({ currentAudioSrc: newDefaultAudioUrl });
        const audioPlayer = this.data.audioPlayerComponent || this.selectComponent('#audioPlayer');
        if (audioPlayer) {
            audioPlayer.updateSrc(newDefaultAudioUrl, { playWhenReady: false });
        }
    },

    /**
     * 处理故事阅读组件的上一步事件
     */
    handleStoryPrev() {
        const prevIndex = this.data.currentStoryIndex - 1;
        if (prevIndex >= 0) {
            this.setData({
                currentStoryIndex: prevIndex
            });
        } else {
            // 返回单词学习
            this.setData({
                currentTab: 1,
                currentWordIndex: this.data.vocabularyWords.length > 0 ? this.data.vocabularyWords.length - 1 : 0
            });
        }
        // 新增：更新音频播放器的默认音源指向新的故事或切换回的单词
        const newDefaultAudioUrl = this.getDefaultAudioUrlForCurrentTab() || '';
        this.setData({ currentAudioSrc: newDefaultAudioUrl });
        const audioPlayer = this.data.audioPlayerComponent || this.selectComponent('#audioPlayer');
        if (audioPlayer) {
            audioPlayer.updateSrc(newDefaultAudioUrl, { playWhenReady: false });
        }
    },

    /**
     * 处理故事完成事件
     */
    handleStoryComplete(e) {
        const {index} = e.detail;

        // 标记故事为已完成
        const stories = this.data.stories;
        stories[index].completed = true;

        this.setData({
            stories,
            learningProgress: {
                ...this.data.learningProgress,
                completed: true
            }
        });

        wx.showToast({
            title: '恭喜完成故事学习！',
            icon: 'success'
        });

        // 可以选择返回上一页或跳转到其他页面
        setTimeout(() => {
            wx.navigateBack();
        }, 1500);
    },

    /**
     * 处理单词发音播放事件
     */
    handleWordPlay(e) {
        console.log(`播放单词 ${e.detail.word} 的发音`);
    },

    /**
     * 处理音频播放事件
     */
    handleAudioPlay() {
        // 此处可能引用了 this.selectComponent('#audioPlayer').updateSrc(audioUrl);
        // 如果 audioUrl 已经是 https 链接 (由 dataHelper 处理后)，则此逻辑不变
        // 如果之前是自己调用 getCloudFileURL，现在 audioUrl 应该已经是转换好的
        console.log('音频开始播放');
    },

    /**
     * 生命周期函数--监听页面初次渲染完成
     */
    onReady() {
        this.setData({
            audioPlayerComponent: this.selectComponent('#audioPlayer')
        });
    },

    /**
     * 生命周期函数--监听页面显示
     */
    onShow() {

    },

    /**
     * 生命周期函数--监听页面隐藏
     */
    onHide() {

    },

    /**
     * 生命周期函数--监听页面卸载
     */
    onUnload() {
        // 停止计时器
        this.stopLearningTimer();
        if (this.learningTimerId) { // 清理 learningTimerId
            clearInterval(this.learningTimerId);
            this.learningTimerId = null;
        }
    },

    /**
     * 页面相关事件处理函数--监听用户下拉动作
     */
    onPullDownRefresh() {

    },

    /**
     * 页面上拉触底事件的处理函数
     */
    onReachBottom() {

    },

    /**
     * 用户点击右上角分享
     */

    /**
     * 根据单词ID查找单词
     */
    findWordById(wordId) {
        return new Promise(resolve => {
            // 从已加载的单词列表中查找
            const word = this.data.vocabularyWords.find(w => w.id === wordId);
            if (word) {
                resolve(word);
            } else {
                // 如果没有找到，尝试从云数据库中查找
                // 实际应用中可能需要调用云函数获取
                resolve(null);
            }
        });
    },

    /**
     * 根据单词文本查找单词
     */
    findWordByText(wordText) {
        return new Promise(resolve => {
            // 从已加载的单词列表中查找
            const word = this.data.vocabularyWords.find(w => w.word.toLowerCase() === wordText.toLowerCase());
            if (word) {
                resolve(word);
            } else {
                // 如果没有找到，尝试从云数据库中查找
                // 实际应用中可能需要调用云函数获取
                resolve(null);
            }
        });
    },


    handlePhonicsAudioPlay(e) {
        try {
            const {audioUrl} = e.detail;
            if (!audioUrl) {
                console.warn('[LearnPage] No audio URL provided for handlePhonicsAudioPlay');
                wx.showToast({ title: '音频地址无效', icon: 'none' });
                return;
            }

            console.log('[LearnPage] handlePhonicsAudioPlay:准备播放音频:', audioUrl);
            this.setData({ currentAudioSrc: audioUrl }); // Keep this to reflect in WXML if needed

            const audioPlayer = this.data.audioPlayerComponent || this.selectComponent('#audioPlayer');
            if (audioPlayer) {
                audioPlayer.updateSrc(audioUrl, { playWhenReady: true });
            } else {
                console.error('[LearnPage] Audio player component not found in handlePhonicsAudioPlay');
                wx.showToast({ title: '播放器加载失败', icon: 'none' });
            }
        } catch (error) {
            console.error('[LearnPage] 音频播放失败 (handlePhonicsAudioPlay):', error);
            wx.showToast({ title: '音频播放失败', icon: 'none' });
        }
    },

    /**
     * 音频暂停事件处理
     */
    handleAudioPause() {
        console.log('[LearnPage] 音频暂停播放');
    },

    /**
     * 音频播放结束事件处理
     */
    handleAudioEnded() {
        console.log('[LearnPage] 音频播放结束');
        // Optionally clear currentAudioSrc or set to a state indicating completion
        // this.setData({ currentAudioSrc: '' }); 
    },

    /**
     * 音频播放错误事件处理
     */
    handleAudioError(e) {
        console.error('[LearnPage] Audio player error event:', e.detail);
        wx.showToast({ title: '音频播放出错', icon: 'none' });
    },

    /**
     * 获取当前标签页下的默认音频URL
     */
    getDefaultAudioUrlForCurrentTab() {
        const { 
            currentTab, 
            phonicsRules, currentRuleIndex, 
            vocabularyWords, currentWordIndex, 
            stories, currentStoryIndex 
        } = this.data;
        let defaultUrl = '';

        try {
            if (currentTab === 0 && phonicsRules && phonicsRules.length > currentRuleIndex && phonicsRules[currentRuleIndex]) {
                defaultUrl = phonicsRules[currentRuleIndex].audioUrl;
            } else if (currentTab === 1 && vocabularyWords && vocabularyWords.length > currentWordIndex && vocabularyWords[currentWordIndex]) {
                defaultUrl = vocabularyWords[currentWordIndex].audioUrl;
            } else if (currentTab === 2 && stories && stories.length > currentStoryIndex && stories[currentStoryIndex]) {
                defaultUrl = stories[currentStoryIndex].audioUrl; // Main story audio
            }
        } catch (error) {
            console.error('[LearnPage] Error getting default audio URL:', error, this.data);
        }
        
        console.log(`[LearnPage] getDefaultAudioUrlForCurrentTab: Tab ${currentTab}, URL: ${defaultUrl}`);
        return defaultUrl;
    },

    /**
     * 处理音频播放器组件请求默认音频源的事件
     */
    handleAudioPlayerRequestDefaultSrc() {
        console.log('[LearnPage] AudioPlayer requested default src.');
        const defaultUrl = this.getDefaultAudioUrlForCurrentTab();

        const audioPlayer = this.data.audioPlayerComponent || this.selectComponent('#audioPlayer');
        if (audioPlayer) {
            if (defaultUrl) {
                console.log('[LearnPage] Providing default URL to AudioPlayer:', defaultUrl);
                this.setData({ currentAudioSrc: defaultUrl }); // Update view binding if any
                audioPlayer.updateSrc(defaultUrl, { playWhenReady: true });
            } else {
                console.warn('[LearnPage] No default URL available for AudioPlayer request.');
                wx.showToast({ title: '当前无默认音频', icon: 'none' });
                // Optionally, tell the audio player to clear its state if no default is available
                // audioPlayer.updateSrc(''); 
            }
        } else {
            console.error('[LearnPage] AudioPlayer component not found on requestdefaultsrc.');
        }
    },

    // 获取当前学习项的名称和图片（示例性，具体实现依赖数据结构）
    getCurrentShareableContent: function() {
        const { currentTab, phonicsRules, currentRuleIndex, vocabularyWords, currentWordIndex, stories, currentStoryIndex } = this.data;
        let titlePart = '';
        let imageUrl = this.data.defaultShareImageUrl; // 默认分享图
        let itemId = null;

        try {
            if (currentTab === 0 && phonicsRules && phonicsRules.length > currentRuleIndex) { // 拼读规则
                const rule = phonicsRules[currentRuleIndex];
                titlePart = `拼读规则 "${rule.title}"`; 
                if (rule.imageUrl) { // 新增：尝试获取拼读规则自身的图片
                    imageUrl = rule.imageUrl;
                }
                console.log('[LearnPage] getCurrentShareableContent: rule:', rule);
                itemId = rule.id; 
            } else if (currentTab === 1 && vocabularyWords && vocabularyWords.length > currentWordIndex) { // 单词学习
                const word = vocabularyWords[currentWordIndex];
                console.log('[LearnPage] getCurrentShareableContent: word:', word);
                titlePart = `单词 "${word.word}"`; 
                if (word.imageUrl) imageUrl = word.imageUrl; 
                itemId = word.id; 
            } else if (currentTab === 2 && stories && stories.length > currentStoryIndex) { // 故事阅读
                const story = stories[currentStoryIndex];
                console.log('[LearnPage] getCurrentShareableContent: story:', story);
                titlePart = `故事 "${story.title}"`; 
                if (story.coverImageUrl) imageUrl = story.coverImageUrl; 
                itemId = story.id; 
            }
        } catch (e) {
            console.error("Error getting shareable content:", e);
        }
        
        return { titlePart, imageUrl, itemId };
    },

    // 分享给朋友 (替换原有函数)
    onShareAppMessage: function () {
        const day = this.data.currentDayNumber;
        const { titlePart, imageUrl, itemId } = this.getCurrentShareableContent();
        const userInfo = app.globalData.userInfo; //  获取用户信息，以包含 openId

        let shareTitle = `我正在【潼学自然拼读】学习第${day}天的课程`; // 基础信息            
        if (titlePart) {
            shareTitle += `，${titlePart}很有趣！`; // 拼接具体内容
        } else {
            shareTitle += `，快来一起进步吧！`;
        }

        let path = `/pages/study/learn/index?day=${day}&initialTab=${this.data.currentTab}&sharerId=${userInfo && userInfo.openId ? userInfo.openId : 'unknown'}`;
        if (itemId) {
            path += `&itemId=${itemId}`; 
        }
        
        return {
            title: shareTitle,
            path: path,
            imageUrl: imageUrl 
        };
    },

    // 分享到朋友圈 (新增函数)
    onShareTimeline: function () {
        const day = this.data.currentDayNumber;
        const { titlePart, itemId } = this.getCurrentShareableContent();
        const userInfo = app.globalData.userInfo; // 获取用户信息，以包含 openId

        let shareTitle = `我在【潼学自然拼读】Day ${day} `; // 基础信息
        if (titlePart) {
            shareTitle += `学习了${titlePart}！`;
        } else {
            shareTitle += `的学习，收获满满！`;
        }
        
        let query = `day=${day}&initialTab=${this.data.currentTab}&sharerId=${userInfo && userInfo.openId ? userInfo.openId : 'unknown'}`;
        if (itemId) {
            query += `&itemId=${itemId}`;
        }

        return {
            title: shareTitle,
            query: query
        };
    }
})
