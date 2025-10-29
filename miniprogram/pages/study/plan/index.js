const app = getApp();
const cloudHelper = require('../../../utils/cloudHelper.js');

Page({
  data: {
    currentWeek: 0,  // 当前选中的周数，0-3对应第1-4周
    weeks: ['第1周', '第2周', '第3周', '第4周'],
    planData: null,
    
    // 用于显示的数据结构
    displayData: [],
    
    tips: [
      '每天坚持学习15-20分钟效果最佳',
      '完成当天学习后，请进行复习巩固',
      '可以使用"练习"功能加强发音训练',
      '遇到困难可以重复学习，直到掌握'
    ],
    
    // 加载状态
    loading: true,
    error: null,
    currentDay: 1, // 用户当前的整体学习进度日 (来自userInfo.progress.current_day)
    calendarTodayLearningDay: 1, // 当前日历日应该学习的计划日 (来自app.globalData)
    isCalendarTodayTaskCompleted: false, // 当前日历日的任务是否已完成
    allUserCompletedDays: [], // 用户所有已完成的计划日列表 (来自userInfo.progress.completed_days)
  },

  onLoad: function(options) {
    // onLoad中可以进行一次初始加载，但onShow更适合页面切换回来时的刷新
  },

  onShow: function() {
    // 页面显示时，从全局数据更新关键状态，并重新加载学习计划
    this._updateStateFromGlobalData();
    this.getLearningPlan(); 
  },

  _updateStateFromGlobalData: function() {
    const globalCalendarDay = app.globalData.calendarTodayLearningDay;
    const userInfo = app.globalData.userInfo;

    let calDay = 1; // 默认值
    if (globalCalendarDay !== undefined && globalCalendarDay !== null) {
      calDay = globalCalendarDay;
    } else {
      console.warn('[PlanPage] app.globalData.calendarTodayLearningDay not found. Using default or previously set value.');
      calDay = this.data.calendarTodayLearningDay; // 保留上次的值或默认值
    }

    let completedDaysList = [];
    let userProgressDay = 1; // 默认值
    if (userInfo && userInfo.progress) {
      completedDaysList = userInfo.progress.completed_days || [];
      userProgressDay = userInfo.progress.current_day || 1;
    } else {
      console.warn('[PlanPage] app.globalData.userInfo or userInfo.progress not found. Using default values.');
      // 如果需要，可以保留上次的 allUserCompletedDays 和 currentDay
      completedDaysList = this.data.allUserCompletedDays;
      userProgressDay = this.data.currentDay;
    }
    
    const isCalTaskDone = completedDaysList.includes(calDay);

    this.setData({
      calendarTodayLearningDay: calDay,
      isCalendarTodayTaskCompleted: isCalTaskDone,
      allUserCompletedDays: completedDaysList,
      currentDay: userProgressDay
    });
    console.log(`[PlanPage] State Updated - Calendar Target Day: ${calDay}, Is Completed: ${isCalTaskDone}, User Progress Day: ${userProgressDay}`);
  },
  
  async getLearningPlan() {
    try {
      this.setData({ loading: true, error: null });
      const result = await cloudHelper.planApi.getPlanItems(); // 获取整个学习计划项
      console.log('[PlanPage] Fetched plan items:', result);
      
      if (result && result.code === 0) {
        const planDataFromServer = result.data;
        
        // 使用已在_updateStateFromGlobalData中设置好的this.data属性
        const processedDisplayData = this.processLearningPlan(
          planDataFromServer,
          this.data.calendarTodayLearningDay,
          this.data.allUserCompletedDays,
          this.data.currentDay // 用户当前的整体学习进度
        );
        
        this.setData({
          planData: planDataFromServer, // 保存原始数据
          displayData: processedDisplayData,
          // 周的计算基于用户当前的整体学习进度日
          currentWeek: Math.floor(((this.data.currentDay || 1) - 1) / 7),
          loading: false
        });
        
      } else {
        this.setData({
          error: result?.message || '获取学习计划失败',
          loading: false
        });
        wx.showToast({ title: '获取学习计划失败', icon: 'none' });
      }
    } catch (error) {
      console.error('[PlanPage] Error fetching/processing learning plan:', error);
      this.setData({ error: '网络异常，请重试', loading: false });
      wx.showToast({ title: '网络异常，请重试', icon: 'none' });
    }
  },
  
  processLearningPlan(planData, calendarTargetDay, userCompletedDays, userOverallProgressDay) {
    const totalDaysInPlan = planData.duration || 28;
    const dailyPlanItems = planData.dailyItems || [];
    const weeksDataStructure = [];
    const numberOfWeeks = Math.ceil(totalDaysInPlan / 7);
    
    for (let weekIndex = 0; weekIndex < numberOfWeeks; weekIndex++) {
      const startDayOfWeek = (weekIndex * 7) + 1;
      const endDayOfWeek = Math.min((weekIndex + 1) * 7, totalDaysInPlan);
      
      let weekTitleInfo = '';
      let weekSubtitleInfo = '';
      if (planData.weeks && planData.weeks[weekIndex]) {
        weekTitleInfo = `第${startDayOfWeek}-${endDayOfWeek}天: ${planData.weeks[weekIndex].title || ''}`;
        weekSubtitleInfo = planData.weeks[weekIndex].subtitle || '';
      }
      
      const daysDataForWeek = [];
      for (let dayNumber = startDayOfWeek; dayNumber <= endDayOfWeek; dayNumber++) {
        const specificDayItem = dailyPlanItems.find(item => item.day === dayNumber);
        let taskTitleForDay = `第${dayNumber}天学习内容`;
        let taskDescriptionForDay = '';
        if (specificDayItem) {
          taskTitleForDay = specificDayItem.title;
          taskDescriptionForDay = specificDayItem.description || '';
        }
        
        let statusForDay = '待学习'; // 默认状态
        if (userCompletedDays.includes(dayNumber)) {
          statusForDay = '已完成';
        } else if (dayNumber === calendarTargetDay) {
          // 如果是日历日的目标学习日，并且尚未完成（上一个if条件没满足），则标记为"今日任务"
          statusForDay = '今日任务';
        }
        // 其他所有未完成的日期（包括用户进度日如果超前于日历日）都保持"待学习"
        
        daysDataForWeek.push({
          day: `第${dayNumber}天`,
          taskTitle: taskTitleForDay,
          description: taskDescriptionForDay,
          status: statusForDay
        });
      }
      
      weeksDataStructure.push({
        title: weekTitleInfo,
        subtitle: weekSubtitleInfo,
        days: daysDataForWeek
      });
    }
    return weeksDataStructure;
  },

  switchWeek: function(e) {
    const weekIndex = e.currentTarget.dataset.index;
    this.setData({ currentWeek: weekIndex });
  },

  goToStudy: function(e) {
    const { day, status } = e.currentTarget.dataset;
    const dayNumberToLearn = parseInt(day.replace(/[^0-9]/g, ''));
    
    // 如果是"待学习"状态，并且目标日期大于用户当前的整体学习进度，则提示用户
    if (status === '待学习' && dayNumberToLearn > this.data.currentDay) {
      wx.showToast({ title: '请先完成前面的课程', icon: 'none' });
      return;
    }

    // 如果状态是"已完成"，则以查看模式打开
    // 如果是"今日任务"或可以学习的"待学习"（即dayNumberToLearn <= this.data.currentDay），则以学习模式打开
    const isViewingMode = status === '已完成';
    
    wx.navigateTo({
      url: `/pages/study/learn/index?day=${dayNumberToLearn}&isViewing=${isViewingMode}`
    });
  },
  
  retryGetPlan: function() {
    this._updateStateFromGlobalData(); // 确保重试时状态也从全局刷新
    this.getLearningPlan();
  },

  goToTodayStudy: function() { // 顶部"今日学习"按钮
    const targetDayForNavigation = this.data.calendarTodayLearningDay;
    const openInViewingMode = this.data.isCalendarTodayTaskCompleted;

    console.log(`[PlanPage] goToTodayStudy triggered. Target Day: ${targetDayForNavigation}, View Mode: ${openInViewingMode}`);

    wx.navigateTo({
      url: `/pages/study/learn/index?day=${targetDayForNavigation}&isViewing=${openInViewingMode}`
    });
  },

  backToHome: function() {
    wx.switchTab({
      url: '/pages/study/index/index'
    });
  },
})
