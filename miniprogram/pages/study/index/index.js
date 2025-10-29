// 学习页面逻辑
const app = getApp()
const dataHelper = require('../../../utils/dataHelper.js'); // + 引入 dataHelper

// 根据连续天数生成颜色，天数越多颜色越鲜艳
// function generateColorByStreak(streak) {
//     // 基础色相为蓝色(210)，随着天数增加，饱和度和亮度变化
//     const hue = 210;
//     // 饱和度从60%到90%，连续天数越多饱和度越高
//     const saturation = 60 + Math.min(30, streak * 2);
//     // 亮度从80%到50%（越低越鲜艳），连续天数越多亮度越低（越鲜艳）
//     const lightness = 80 - Math.min(30, streak * 2);

//     return `hsl(${hue}, ${saturation}%, ${lightness}%)`;
// }

function generateColorByStreak(streak) {
    // 使用更明显的颜色阶梯
    const colors = [
        'hsl(210, 70%, 85%)',  // 1天 - 浅蓝
        'hsl(210, 75%, 75%)',  // 2天 - 稍深
        'hsl(210, 80%, 65%)',  // 3天 - 中等
        'hsl(210, 85%, 55%)',  // 4-6天 - 较深
        'hsl(210, 90%, 45%)',  // 7天+ - 深蓝
    ];
    
    if (streak <= 0) return '#E0E0E0';
    if (streak === 1) return colors[0];
    if (streak === 2) return colors[1];
    if (streak === 3) return colors[2];
    if (streak <= 6) return colors[3];
    return colors[4];
}

Page({
    data: {
        userInfo: null, // 初始化为 null
        hasUserInfo: false,
        canIUse: wx.canIUse('button.open-type.getUserInfo'),

        // 学习计划数据
        userOverallProgressDay: 1, // 用户在整个学习计划中的当前进度日 (用于进度条和红点)
        selectedDay: 1,    // 当前在周视图中选中的天数（用于预览）
        totalDays: 28, // 会被 planData.duration 更新
        currentWeek: 1,
        weeks: [
            {id: 1, name: '第1周'},
            {id: 2, name: '第2周'},
            {id: 3, name: '第3周'},
            {id: 4, name: '第4周'}
        ],
        days: [1, 2, 3, 4, 5, 6, 7],

        // 所有连续学习天数组
        allStreakGroups: [],

        // 当前显示的连续学习天数组
        visibleStreakGroups: [],

        currentWeekContent: '', // 周内容描述将动态生成

        // 学习内容
        todayLessons: [],  // 固定为日历日目标计划日的任务 (calendarTargetPlanDay 的任务)
        previewLessons: [], // 预览日 (selectedDay) 的任务

        // 加载状态
        loading: true,              // 初始时骨架屏/主loading显示
        firstScreenDataLoaded: false, // 标记首屏可用数据（缓存或服务器）是否已加载
        previewLoading: false,
        error: null,
        planLoaded: false,          // 标记计划数据是否已成功加载（缓存或服务器）
        planData: null,             // 初始化为 null, 将由 dataHelper.getLearningPlan() 获取

        // 内部状态，不用于wxml
        // _isFetchingUserData: false, // dataHelper 内部管理
        // _isFetchingPlanData: false, // dataHelper 内部管理
        _isFetchingDailyTasks: false, // 用于标记 "calendarTargetPlanDay" 任务的获取状态
        _isFetchingPreviewTasks: false, // 新增，用于标记预览任务的获取状态
        _isFetchingAllData: false, 
        _isRefreshingProgress: false,

        // 新增：日历日的目标学习日及其完成状态
        calendarTargetPlanDay: 1,     // 当前日历日应该学习的计划日
        isCalendarTargetDayCompleted: false, // calendarTargetPlanDay 是否已完成
        selectedDayCompleted: false,  // selectedDay 是否已完成
        lastFetchedCalendarTargetDayTasks: null, // 记录 todayLessons 是为哪个plan_day获取的
    },

    // 辅助函数：获取 YYYY-MM-DD 格式的日期字符串
    getTodayDateString: function() {
        const d = new Date();
        return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    },
    
    // 新增：确定并设置当前日历日的目标学习计划日
    determineAndSetCalendarTargetPlanDay: async function() {
        if (!this.data.userInfo || !this.data.userInfo.progress) {
            console.warn("determineAndSetCalendarTargetPlanDay: 用户信息未加载, 无法确定目标日");
            return;
        }
        
        const todayStr = this.getTodayDateString();
        const storedTargetInfo = wx.getStorageSync('calendarTargetPlanDayInfo'); // 这个本地缓存可以保留，用于快速确定目标日
        let targetDayForCalendarDate;

        if (storedTargetInfo && storedTargetInfo.date === todayStr) {
            targetDayForCalendarDate = storedTargetInfo.planDay;
        } else {
            targetDayForCalendarDate = this.data.userInfo.progress.current_day;
            wx.setStorageSync('calendarTargetPlanDayInfo', { date: todayStr, planDay: targetDayForCalendarDate });
        }

        if (app.globalData.calendarTodayLearningDay !== targetDayForCalendarDate) {
            app.globalData.calendarTodayLearningDay = targetDayForCalendarDate;
            console.log(`[StudyIndex] Updated app.globalData.calendarTodayLearningDay to: ${targetDayForCalendarDate}`);
        }

        let isCompleted = this.data.userInfo.progress.completed_days.includes(targetDayForCalendarDate);
        if (this.data.userInfo.progress.current_day > targetDayForCalendarDate) {
            isCompleted = true;
        }
        
        let dataToSet = {
            calendarTargetPlanDay: targetDayForCalendarDate,
            isCalendarTargetDayCompleted: isCompleted,
        };

        let needsToFetchTasks = false;
        if (this.data.lastFetchedCalendarTargetDayTasks !== targetDayForCalendarDate || 
            (this.data.lastFetchedCalendarTargetDayTasks === targetDayForCalendarDate && this.data.todayLessons.length === 0 && !this.data._isFetchingDailyTasks) ) {
            
            if(this.data.lastFetchedCalendarTargetDayTasks !== targetDayForCalendarDate){
                 dataToSet.todayLessons = []; 
            }
            needsToFetchTasks = true;
        }
        
        this.setData(dataToSet);

        if (needsToFetchTasks) {
            // await this.fetchAndCacheDailyTasks(targetDayForCalendarDate, false, true); // 改为调用 dataHelper
            await this.loadDailyTasksForDay(targetDayForCalendarDate, false, true);
        }
    },

    onLoad: async function () {
        console.time('onLoadExecution');
        this.setData({loading: true, error: null }); // 初始加载状态
        // 确保开启了分享功能
        wx.showShareMenu({
            withShareTicket: true,
            menus: ['shareAppMessage'] // 只启用分享给朋友
        });
        await this.fetchAllDataFromServerAndRender(); 
        console.timeEnd('onLoadExecution');
    },

// 修正后的 processStreakGroups 函数
processStreakGroups(userInfo) {
    console.time('processStreakGroups');
    
    // 优先使用真实学习日期来生成连续组
    const studyDates = userInfo.progress?.study_dates || [];
    const completedDays = userInfo.progress?.completed_days || [];
    
    if (studyDates.length > 0 && completedDays.length > 0) {
        // 基于学习日期和完成天数的对应关系生成连续组
        return this.generateStreakGroupsByStudyDates(studyDates, completedDays);
    }
    
    // 降级处理：如果没有学习日期数据，使用完成天数（但这种情况下无法显示真实连续性）
    if (completedDays.length > 0) {
        console.warn('缺少学习日期数据，使用完成天数生成连续组（可能不准确）');
        return this.processStreakGroupsByDays(completedDays);
    }
    
    console.timeEnd('processStreakGroups');
    return [];
},


// 新增：基于学习日期和完成天数生成连续组
generateStreakGroupsByStudyDates: function(studyDates, completedDays) {
    if (studyDates.length !== completedDays.length) {
        console.warn('学习日期和完成天数数量不匹配', {
            studyDates: studyDates.length,
            completedDays: completedDays.length
        });
    }
    
    // 创建日期和天数的对应关系
    const dateToDay = {};
    const minLength = Math.min(studyDates.length, completedDays.length);
    
    for (let i = 0; i < minLength; i++) {
        dateToDay[studyDates[i]] = completedDays[i];
    }
    
    // 按日期排序
    const sortedDates = [...studyDates].sort();
    const streakGroups = [];
    
    if (sortedDates.length === 0) return [];
    
    // 分析连续的学习日期
    let currentStreakDates = [sortedDates[0]];
    
    for (let i = 1; i < sortedDates.length; i++) {
        const prevDate = new Date(sortedDates[i - 1]);
        const currDate = new Date(sortedDates[i]);
        const diffDays = (currDate - prevDate) / (1000 * 60 * 60 * 24);
        
        if (diffDays === 1) {
            // 连续的日期
            currentStreakDates.push(sortedDates[i]);
        } else {
            // 不连续，结束当前连续组
            const streakDays = currentStreakDates.map(date => dateToDay[date]).filter(day => day !== undefined);
            if (streakDays.length > 0) {
                streakGroups.push({
                    days: streakDays.sort((a, b) => a - b),
                    streak: streakDays.length,
                    dates: [...currentStreakDates]
                });
            }
            currentStreakDates = [sortedDates[i]];
        }
    }
    
    // 添加最后一个连续组
    const lastStreakDays = currentStreakDates.map(date => dateToDay[date]).filter(day => day !== undefined);
    if (lastStreakDays.length > 0) {
        streakGroups.push({
            days: lastStreakDays.sort((a, b) => a - b),
            streak: lastStreakDays.length,
            dates: [...currentStreakDates]
        });
    }
    
    // 为每个连续组生成颜色
    return streakGroups.map(group => ({
        ...group,
        color: generateColorByStreak(group.streak)
    }));
},

    // 处理连续学习天数组
    processStreakGroupsOld(userInfo) {
        console.time('processStreakGroups'); // <--- 添加计时开始

            // 优先使用真实连续学习统计
        if (userInfo.progress?.streak_stats) {
            const streakStats = userInfo.progress.streak_stats;
            const studyDates = userInfo.progress.study_dates || [];
            
            // 基于真实学习日期生成连续组
            return this.generateRealStreakGroups(studyDates, streakStats);
        }
        
        // 降级到原有逻辑（基于完成天数）
        const completedDays = userInfo.progress?.completed_days || [];

        if (!completedDays || completedDays.length === 0) {
            console.timeEnd('processStreakGroups'); // <--- 添加计时结束
            return []; // 修改：确保返回空数组
        }
        // 将完成的天数按照连续情况分组
        const sortedDays = [...completedDays].sort((a, b) => a - b);
        const streakGroups = [];
        if (sortedDays.length === 0) {
            console.timeEnd('processStreakGroups'); // <--- 添加计时结束
            return []; // 再次检查以防空数组错误
        }
        let currentStreak = [sortedDays[0]];

        for (let i = 1; i < sortedDays.length; i++) {
            // 如果是连续的天数，添加到当前streak
            if (sortedDays[i] === sortedDays[i - 1] + 1) {
                currentStreak.push(sortedDays[i])
            } else {
                // 不连续，结束当前streak并开始新的streak
                streakGroups.push({
                    days: currentStreak,
                    streak: currentStreak.length
                })
                currentStreak = [sortedDays[i]]
            }
        }

        // 添加最后一个streak
        streakGroups.push({
            days: currentStreak,
            streak: currentStreak.length
        })

        // 为每个streak生成颜色
        const result = streakGroups.map(group => { // <--- 修改：存储结果以便返回
            return {
                ...group,
                color: generateColorByStreak(group.streak)
            }
        });
        console.timeEnd('processStreakGroups'); // <--- 添加计时结束
        return result; // <--- 修改：返回结果
    },

    // 新增：基于真实学习日期生成连续组
    generateRealStreakGroups: function(studyDates, streakStats) {
        if (!studyDates || studyDates.length === 0) {
            return [];
        }

        // 将学习日期转换为天数（相对于开始日期）
        const sortedDates = [...studyDates].sort();
        const startDate = new Date(sortedDates[0]);
        
        const studyDaysNumbers = sortedDates.map(dateStr => {
            const date = new Date(dateStr);
            return Math.floor((date - startDate) / (1000 * 60 * 60 * 24)) + 1;
        });

        // 使用原有的 processStreakGroups 逻辑处理天数数组
        return this.processStreakGroupsByDays(studyDaysNumbers);
    },

    processStreakGroupsByDays: function(dayNumbers) {
        const sortedDays = [...dayNumbers].sort((a, b) => a - b);
        const streakGroups = [];
        
        if (sortedDays.length === 0) return [];
        
        let currentStreak = [sortedDays[0]];
    
        for (let i = 1; i < sortedDays.length; i++) {
            if (sortedDays[i] === sortedDays[i - 1] + 1) {
                currentStreak.push(sortedDays[i]);
            } else {
                streakGroups.push({
                    days: currentStreak,
                    streak: currentStreak.length
                });
                currentStreak = [sortedDays[i]];
            }
        }
    
        streakGroups.push({
            days: currentStreak,
            streak: currentStreak.length
        });
    
        return streakGroups.map(group => ({
            ...group,
            color: generateColorByStreak(group.streak)
        }));
    },

    // 更新周内容描述
    updateWeekContent(planData) {
        if (!planData || !planData.weeks || planData.weeks.length === 0) {
            // console.warn("updateWeekContent: 计划数据或周数据为空");
            const defaultContent = `第${(this.data.currentWeek - 1) * 7 + 1}-${Math.min(this.data.currentWeek * 7, this.data.totalDays)}天：学习内容加载中...`;
            if (!this.data.currentWeekContent) {
                this.setData({currentWeekContent: defaultContent});
            }
            return;
        }
        const weekIndex = this.data.currentWeek - 1; 
        if (planData.weeks[weekIndex]) {
            const week = planData.weeks[weekIndex];
            const startDay = weekIndex * 7 + 1;
            const endDay = Math.min((weekIndex + 1) * 7, planData.duration || this.data.totalDays);
            this.setData({
                currentWeekContent: `第${startDay}-${endDay}天：${week.title || '相关内容'}`
            });
        } else {
            const fallbackStartDay = (this.data.currentWeek - 1) * 7 + 1;
            const fallbackEndDay = Math.min(this.data.currentWeek * 7, this.data.totalDays);
            this.setData({
                currentWeekContent: `第${fallbackStartDay}-${fallbackEndDay}天：周内容描述加载中...`
            });
        }
    },

    // 获取每日学习任务 (旧方法，将被废弃)
    // async getDailyTasks(day) { ... },

    // 预览某天学习任务（selectedDay 的任务，非 calendarTargetPlanDay）
    async previewDailyTasks(day) {
        if (day === this.data.calendarTargetPlanDay) {
            this.setData({ previewLessons: [] });
            return;
        }
        console.time(`previewDailyTasks_for_selectedDay_${day}`);
        
        const isSelectedCompleted = this.data.userInfo && this.data.userInfo.progress && this.data.userInfo.progress.completed_days.includes(day);
        this.setData({ selectedDayCompleted: !!isSelectedCompleted });

        // await this.fetchAndCacheDailyTasks(day, true); // 改为调用 dataHelper
        await this.loadDailyTasksForDay(day, true, false);
        console.timeEnd(`previewDailyTasks_for_selectedDay_${day}`);
    },


    // 更新当前可见的连续学习天数组
    updateVisibleStreakGroups: function (weekId) {
        console.time(`updateVisibleStreakGroups_week_${weekId}`); // <--- 添加计时开始
        const startDay = (weekId - 1) * 7 + 1;
        const endDay = weekId * 7;

        // 筛选出当前周内的连续学习天数组
        const visibleStreakGroups = this.data.allStreakGroups.filter(group => {
            // 检查该组是否有天数在当前周内
            return group.days.some(day => day >= startDay && day <= endDay);
        }).map(group => {
            // 对于跨周的连续天数组，只显示当前周内的部分
            const visibleDays = group.days.filter(day => day >= startDay && day <= endDay);
            if (visibleDays.length === 0) return null; // 如果当前周没有该连续组的天数，则过滤掉

            // 计算在当前周内的相对位置
            // 使用精确的位置计算，确保背景不偏移
            const firstDayIndex = (visibleDays[0] - startDay);
            const lastDayIndex = (visibleDays[visibleDays.length - 1] - startDay);

            // 计算精确的位置和宽度
            const position = firstDayIndex * (100 / 7); // 位置百分比
            const width = (lastDayIndex - firstDayIndex + 1) * (100 / 7); // 宽度百分比

            return {
                ...group,
                visibleDays: visibleDays,
                position: position,
                width: width
            };
        }).filter(Boolean); // 移除 null 项，防止 map 返回 null 导致错误

        this.setData({
            visibleStreakGroups: visibleStreakGroups
        });
        console.timeEnd(`updateVisibleStreakGroups_week_${weekId}`); // <--- 添加计时结束
    },

    onShow: async function () { 
        console.time('onShowExecution');
        // onShow 的逻辑简化：主要依赖 refreshUserProgressRelatedData 来更新动态数据
        // fetchAllDataFromServerAndRender 应该在 onLoad 完成了初始加载
        if (this.data.firstScreenDataLoaded) { // 确保初始数据已加载过一次
            await this.refreshUserProgressRelatedData();
        } else if (!this.data.loading && !this.data._isFetchingAllData) {
            // 如果首次加载失败或未完成，onShow时再次尝试
            // console.log('[onShow] First screen data not loaded, retrying fetchAllDataFromServerAndRender');
            this.setData({loading: true, error: null}); 
            await this.fetchAllDataFromServerAndRender(); 
        }
        console.timeEnd('onShowExecution');
    },

    // 切换周数
    switchWeek: function (e, isInternalCall = false) {

        console.error('switchWeek:', e);

        const weekId = e.currentTarget.dataset.id;
        console.time(`switchWeek_to_week_${weekId}`);
        if (!this.data.planData && this.data.firstScreenDataLoaded && !isInternalCall) { // planData可能还未从服务器加载回来，但首屏可能已用缓存渲染
            const tempStartDay = (weekId - 1) * 7 + 1;
            const tempDays = Array.from({length: 7}, (_, i) => tempStartDay + i).filter(d => d <= this.data.totalDays);
            this.setData({
                currentWeek: weekId,
                days: tempDays.length > 0 ? tempDays : this.data.days,
                currentWeekContent: `第${tempStartDay}-${Math.min(weekId * 7, this.data.totalDays)}天：内容加载中...`
            });
            this.updateVisibleStreakGroups(weekId);
            console.timeEnd(`switchWeek_to_week_${weekId}`);
            return;
        }

        if (!this.data.planData && !isInternalCall) { // 如果 planData 彻底没有（包括缓存也没有显示时），并且不是内部调用，则不进行切换
            console.timeEnd(`switchWeek_to_week_${weekId}`);
            return;
        }


        let days = [];
        let weekContent = '';

        // 根据周数计算天数
        const startDay = (weekId - 1) * 7 + 1;
        for (let i = 0; i < 7; i++) {
            const day = startDay + i;
            if (day <= this.data.totalDays) {
                days.push(day);
            }
        }

        // 获取对应周的内容描述
        const weekIndex = weekId - 1; // weekId 是 1-based
        // 确保 planData.weeks 存在且 weekIndex 有效
        if (this.data.planData && this.data.planData.weeks && this.data.planData.weeks[weekIndex]) {
            const weekData = this.data.planData.weeks[weekIndex];
            const sDay = (weekIndex * 7) + 1;
            const eDay = Math.min((weekIndex + 1) * 7, this.data.planData.duration || this.data.totalDays);
            weekContent = `第${sDay}-${eDay}天：${weekData.title || '相关内容'}`;
        } else {
            // 默认或备用描述
            const defaultWeekContents = [
                `第1-${Math.min(7, this.data.totalDays)}天：基础辅音和短元音规则`,
                `第8-${Math.min(14, this.data.totalDays)}天：辅音组合和长元音规则`,
                `第15-${Math.min(21, this.data.totalDays)}天：复杂音节和重音规则`,
                `第22-${Math.min(28, this.data.totalDays)}天：综合发音练习`
            ];
            weekContent = defaultWeekContents[weekIndex] || `第${startDay}-${Math.min(weekId * 7, this.data.totalDays)}天：学习内容`;
        }

        this.setData({
            currentWeek: weekId,
            days: days.length > 0 ? days : this.data.days, // 确保days不为空
            currentWeekContent: weekContent
        });

        // 更新当前周的连续学习天数组
        this.updateVisibleStreakGroups(weekId);
        console.timeEnd(`switchWeek_to_week_${weekId}`);
    },

    // 新方法：预览某天内容（替代原来的selectDay方法）
    previewDay: async function (e) { // 修改为 async
        const day = e.currentTarget.dataset.day;

        // 更新 selectedDay 及其完成状态
        const isSelectedCompleted = this.data.userInfo && this.data.userInfo.progress && this.data.userInfo.progress.completed_days.includes(day);
        this.setData({ 
            selectedDay: day,
            selectedDayCompleted: !!isSelectedCompleted
        });

        if (day === this.data.calendarTargetPlanDay) {
            // 如果点击的是日历目标日，清空预览区，因为内容已在 "今日学习" 区显示
            this.setData({ previewLessons: [] });
            // selectedDayCompleted 已在上面设置，它同时也是 isCalendarTargetDayCompleted (如果day是calendarTargetPlanDay)
        } else {
            // 点击的是其他日期，加载预览内容
            await this.previewDailyTasks(day);
        }
    },

    // 开始今日学习 - 始终使用userCurrentDay
    startTodayStudy: function () { // 点击 "开始今日学习"
        if (!this.data.userInfo || !this.data.planData) {
            wx.showToast({title: '学习数据加载中，请稍候', icon: 'none'});
            return;
        }
        // 始终跳转到日历目标日的学习页
        wx.navigateTo({
            url: `/pages/study/learn/index?day=${this.data.calendarTargetPlanDay}&isViewing=false`
        });
    },

    // 查看全部学习计划
    viewAllPlan: function () {
        wx.navigateTo({
            url: '/pages/study/plan/index'
        });
    },

    // 跳转到成就详情
    navigateToAchievement: function (e) {
        const achievementId = e.currentTarget.dataset.id;
        wx.navigateTo({
            url: `/pages/study/achievement/achievement?id=${achievementId}` // 假设有这个页面
        });
    },

    // 获取用户信息 (此方法通常用于button open-type="getUserInfo"，在当前版本小程序中可能不常用或已废弃)
    getUserInfo: function (e) {
        if (e.detail.userInfo) {
            // 在新版小程序中，此方法获取到的可能是匿名头像昵称
            // 真实的用户信息应通过登录流程和后台获取
            // console.log("getUserInfo (button):", e.detail.userInfo);
            // 这里的逻辑可能需要根据实际的用户登录和信息更新策略调整
            // app.globalData.userInfo = { ...app.globalData.userInfo, ...e.detail.userInfo };
            // this.setData({
            //   userInfo: app.globalData.userInfo,
            //   hasUserInfo: true
            // });
        }
    },

    // ===== 新增和修改的函数 =====

    // 统一的数据加载和渲染入口 (替代原 onLoad 中的分散逻辑和 loadDataFromCacheAndRender)
    fetchAllDataFromServerAndRender: async function (forceRefresh = false) {
        console.time('fetchAllDataFromServerAndRender');
        if (this.data._isFetchingAllData && !forceRefresh) {
            console.warn('fetchAllDataFromServerAndRender is already running.');
            console.timeEnd('fetchAllDataFromServerAndRender');
            return;
        }
        this.setData({ _isFetchingAllData: true });

        if (!this.data.firstScreenDataLoaded) { 
            this.setData({ loading: true, error: null });
        }

        try {
            console.time('fetchAllData_UserInfo_and_LearningPlan_Parallel_with_DataHelper');
            const [userInfo, planDataWrapper] = await Promise.all([
                dataHelper.getUserInfo(forceRefresh),
                dataHelper.getLearningPlan(forceRefresh) // dataHelper.getLearningPlan 返回的是包装对象 {code, message, data: [planObject]}
            ]);
            console.timeEnd('fetchAllData_UserInfo_and_LearningPlan_Parallel_with_DataHelper');

            console.log('[StudyIndex] planDataWrapper received from dataHelper:', JSON.parse(JSON.stringify(planDataWrapper)));

            let criticalDataError = false;
            if (userInfo) {
                const newAllStreakGroups = this.processStreakGroups(userInfo);
                this.setData({
                    userInfo: userInfo,
                    hasUserInfo: true,
                    userOverallProgressDay: userInfo.progress?.current_day || 1,
                    allStreakGroups: newAllStreakGroups
                });
                    // 确保连续组颜色立即更新
                if (newAllStreakGroups.length > 0) {
                    const currentWeek = Math.ceil((userInfo.progress?.current_day || 1) / 7);
                    this.updateVisibleStreakGroups(currentWeek);
                }
            } else {
                criticalDataError = true;
                console.error('fetchAllDataFromServerAndRender: 用户信息获取失败');
                // this.setData({ error: '用户信息加载失败，请稍后重试' }); // 错误信息统一在catch处理
            }

            // 从包装对象中提取实际的计划数据
            const actualPlanData = planDataWrapper && planDataWrapper.data && Array.isArray(planDataWrapper.data) && planDataWrapper.data.length > 0 
                                   ? planDataWrapper.data[0] 
                                   : null;
            
            console.log('[StudyIndex] actualPlanData extracted:', JSON.parse(JSON.stringify(actualPlanData)));

            if (actualPlanData) {
                this.setData({
                    planData: actualPlanData, // 设置为实际的计划对象
                    totalDays: actualPlanData.duration || 28,
                    planLoaded: true 
                });
                this.updateWeekContent(actualPlanData); 
            } else {
                criticalDataError = true;
                console.error('fetchAllDataFromServerAndRender: 实际的学习计划数据获取失败或为空');
            }

            if (criticalDataError) {
                throw new Error('关键数据（用户或计划）加载失败');
            }

            // 2. 用户信息和计划加载完毕后，设置日历目标日，并获取其任务
            // selectedDay 也在此处根据进度初始化
            if (this.data.userInfo) {
                const currentProgressDay = this.data.userInfo.progress?.current_day || 1;
                this.setData({ selectedDay: currentProgressDay }); // 初始化selectedDay
                await this.determineAndSetCalendarTargetPlanDay(); 
            }
            
            // 3. 更新周视图相关 (依赖 userInfo 和 planData)
            if (this.data.userInfo && this.data.planData) {
                const currentDayForWeekCalc = this.data.userOverallProgressDay; 
                const currentWeek = Math.ceil(currentDayForWeekCalc / 7);
                if (this.data.currentWeek !== currentWeek || this.data.days.length === 0 || forceRefresh) {
                    this.setData({currentWeek}); 
                    this.switchWeek({currentTarget: {dataset: {id: currentWeek}}}, true /*isInternalCall*/); 
                }
            }

            this.setData({error: null, firstScreenDataLoaded: true });

        } catch (error) {
            console.error('fetchAllDataFromServerAndRender 错误:', error);
            if (!this.data.firstScreenDataLoaded) { // 仅当首屏未成功渲染时，才显示全局错误
                this.setData({ error: error.message || '数据加载失败，请检查网络后重试' });
            }
        } finally {
            this.setData({
                loading: false, // 无论成功失败，最终都关闭loading
                _isFetchingAllData: false
            });
            console.timeEnd('fetchAllDataFromServerAndRender');
        }
    },

    // 封装：获取并处理每日任务（使用dataHelper）
    loadDailyTasksForDay: async function (day, isPreview = false, isForCalendarTargetDay = false, forceRefresh = false) {
        const timerLabel = isPreview ? `loadDaily_Preview_day_${day}` : (isForCalendarTargetDay ? `loadDaily_CalendarTarget_day_${day}` : `loadDaily_Other_day_${day}`);
        console.time(timerLabel);

        let fetchingFlagKey = '_isFetchingDailyTasks'; 
        if (isPreview) fetchingFlagKey = '_isFetchingPreviewTasks';
        
        if ((isForCalendarTargetDay || isPreview) && this.data[fetchingFlagKey] && !forceRefresh) { 
             console.warn(`${fetchingFlagKey} for day ${day} is already running.`);
             console.timeEnd(timerLabel);
             return isPreview ? (this.data.previewLessons || []) : (this.data.todayLessons || []);
        }

        if (isPreview) this.setData({previewLoading: true, _isFetchingPreviewTasks: true});
        else if (isForCalendarTargetDay) this.setData({_isFetchingDailyTasks: true});

        let tasksToReturn = [];

        try {
            // currentPlanData 现在应该是正确的计划对象了
            const currentPlanData = this.data.planData;
            if (!currentPlanData) {
                console.warn(`无法获取第 ${day} 天任务：计划数据 (this.data.planData) 未加载`);
                if (isPreview) this.setData({previewLessons: []});
                return [];
            }
            
            // 主要尝试 _id，因为日志显示它是有效的
            const planId = currentPlanData._id || currentPlanData.plan_id || currentPlanData.id || currentPlanData.learning_plan_id;
            
            if (!planId) {
                console.warn(`无法获取第 ${day} 天任务：计划ID未知。Checked fields: _id, plan_id, id, learning_plan_id. currentPlanData:`, JSON.parse(JSON.stringify(currentPlanData)));
                if (isPreview) this.setData({previewLessons: []});
                return [];
            }

            const result = await dataHelper.getDailyTasks(planId, day, forceRefresh);
            // dataHelper.getDailyTasks 内部已处理缓存和云函数调用，并返回格式化后的 tasks 和 planItemId

            if (result && result.tasks) {
                const formattedTasks = result.tasks;
                // const planItemId = result.planItemId; // planItemId 在 dataHelper 返回，但此页面似乎不直接使用

                if (isPreview) {
                    this.setData({previewLessons: formattedTasks});
                } else if (isForCalendarTargetDay) {
                    this.setData({todayLessons: formattedTasks, lastFetchedCalendarTargetDayTasks: day});
                }
                tasksToReturn = formattedTasks;
            } else {
                console.warn(`获取第 ${day} 天任务失败或任务为空(dataHelper) for ${isPreview ? 'preview' : (isForCalendarTargetDay ? 'calendarTarget' : 'other')}`);
                if (isPreview) {
                    this.setData({previewLessons: []}); 
                } else if (isForCalendarTargetDay) {
                    this.setData({todayLessons: [], lastFetchedCalendarTargetDayTasks: day});
                }
                tasksToReturn = []; 
            }
        } catch (error) {
            console.error(`loadDailyTasksForDay (day ${day}, isPreview: ${isPreview}, isForCal: ${isForCalendarTargetDay}) 错误:`, error);
            if (isPreview) this.setData({previewLessons: []});
            else if (isForCalendarTargetDay) this.setData({todayLessons: [], lastFetchedCalendarTargetDayTasks: day}); 
            tasksToReturn = [];
        } finally {
            if (isPreview) this.setData({previewLoading: false, _isFetchingPreviewTasks: false});
            else if (isForCalendarTargetDay) this.setData({_isFetchingDailyTasks: false});
            console.timeEnd(timerLabel);
        }
        return tasksToReturn; 
    },

    // onShow时的静默刷新逻辑
    refreshUserProgressRelatedData: async function () {
        console.time('refreshUserProgressRelatedData');
        if (this.data._isRefreshingProgress) { console.warn('refreshUserProgressRelatedData is already running.'); return; }
        this.setData({_isRefreshingProgress: true});
        try {
            const serverUserInfo = await dataHelper.getUserInfo(true); // 强制刷新用户信息

            if (serverUserInfo) {
                // dataHelper.getUserInfo 内部已经更新了 app.globalData.userInfo 和缓存
                // 此处只需处理页面相关的 setData
                const cachedUserInfo = this.data.userInfo; // 获取刷新前的页面userInfo进行比较
                const currentOverallProgressDay = serverUserInfo.progress?.current_day || 1;
                const cachedOverallProgressDay = cachedUserInfo?.progress?.current_day || 1;
                const completedDaysChanged = JSON.stringify(serverUserInfo.progress?.completed_days) !== JSON.stringify(cachedUserInfo?.progress?.completed_days);

                // 仅当数据实际变化时才执行复杂的setData和后续逻辑
                if (currentOverallProgressDay !== cachedOverallProgressDay || completedDaysChanged || 
                    JSON.stringify(serverUserInfo) !== JSON.stringify(cachedUserInfo)) { 

                    const newAllStreakGroups = this.processStreakGroups(serverUserInfo);
                    let dataToSet = {
                        userInfo: serverUserInfo, // 更新页面 userInfo
                        hasUserInfo: true,
                        userOverallProgressDay: currentOverallProgressDay,
                        allStreakGroups: newAllStreakGroups
                    };

                    if (newAllStreakGroups.length > 0) {
                        this.updateVisibleStreakGroups(this.data.currentWeek);
                    }


                    // selectedDay 的更新逻辑：如果之前等于旧的进度日，且进度日变了，则同步
                    if (this.data.selectedDay === cachedOverallProgressDay && cachedOverallProgressDay !== currentOverallProgressDay) {
                        dataToSet.selectedDay = currentOverallProgressDay;
                    }
                    this.setData(dataToSet);

                    // 用户信息已更新，现在重新确定日历目标日并获取其任务
                    await this.determineAndSetCalendarTargetPlanDay();

                    // 更新周视图
                    const newCurrentWeek = Math.ceil(currentOverallProgressDay / 7);
                    if (this.data.currentWeek !== newCurrentWeek || cachedOverallProgressDay !== currentOverallProgressDay) {
                        this.setData({currentWeek: newCurrentWeek});
                        this.switchWeek({currentTarget: {dataset: {id: newCurrentWeek}}}, true);
                    }
                } else {
                    // 即使 userInfo 主要字段未变，也检查一下日历目标日（例如跨天）
                     await this.determineAndSetCalendarTargetPlanDay();
                }
            } else {
                 // 如果获取 serverUserInfo 失败，也尝试基于现有 userInfo 更新日历目标日
                 if(this.data.userInfo) await this.determineAndSetCalendarTargetPlanDay();
            }
        } catch (error) {
            console.error('onShow 静默更新用户信息失败:', error);
            if(this.data.userInfo) await this.determineAndSetCalendarTargetPlanDay();
        } finally {
            this.setData({_isRefreshingProgress: false});
            console.timeEnd('refreshUserProgressRelatedData');
        }
    },

    // 新增：跳转到练习Tab (需求3)
    navigateToPractice: function() {
        wx.switchTab({ // 假设"练习"是 Tab 页
            url: '/pages/practice/index/index', // 请根据实际练习tab的路径调整
            fail: (err) => {
                console.error("跳转到练习Tab失败", err);
                wx.showToast({ title: '无法跳转到练习页', icon: 'none' });
            }
        });
    },

    // 新增：跳转到复习Tab (需求3)
    navigateToReview: function() {
        wx.switchTab({ // 假设"复习"是 Tab 页
            url: '/pages/review/index/index', // 请根据实际复习tab的路径调整
            fail: (err) => {
                console.error("跳转到复习Tab失败", err);
                wx.showToast({ title: '无法跳转到复习页', icon: 'none' });
            }
        });
    },

    // 新增：查看已完成日期的学习内容 (需求4)
    viewCompletedDayContent: function(e) {
        const day = e.currentTarget.dataset.day;
        if (!day) {
            console.error("viewCompletedDayContent: 未获取到day参数");
            return;
        }
        wx.navigateTo({
            url: `/pages/study/learn/index?day=${day}&isViewing=true`, 
            fail: (err) => {
                console.error(`跳转到学习页(浏览模式) day ${day} 失败`, err);
                wx.showToast({ title: '无法查看内容', icon: 'none' });
            }
        });
    },

    // 用于 WXML 中重试按钮调用
    retryFetchAllData: function () {
        this.setData({error: null, loading: true, firstScreenDataLoaded: false}); 
        this.fetchAllDataFromServerAndRender(true); // 调用统一的加载函数，并强制刷新
    },

    // 监听用户下拉刷新动作
    onPullDownRefresh: async function () {
        // ... existing code ...
    },

    onShareAppMessage: function () {
        const userInfo = this.data.userInfo; // 假设用户信息在 this.data.userInfo
        let shareTitle = '我正在【潼学自然拼读】学习自然拼读，快来一起加入吧！';
        let streakDays = 0; 

        // 示例：动态获取连续学习天数
        if (userInfo && userInfo.progress && userInfo.progress.streak_stats && userInfo.progress.streak_stats.current_streak > 0) {
            streakDays = userInfo.progress.streak_stats.current_streak;
            shareTitle = `我已经在【潼学自然拼读】坚持学习${streakDays}天啦！你也来试试？`;
        }
        
        const defaultImageUrl = '/images/share_default_home.png'; 

        return {
            title: shareTitle,
            path: '/pages/study/index/index?sharerId=' + (userInfo && userInfo.openId ? userInfo.openId : 'unknown'), 
            imageUrl: defaultImageUrl 
        };
    },
});
