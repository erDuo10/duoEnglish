// pages/testProgress/testProgress.js
Page({
  data: {
    planItemIdDay2: 'plan_day_002',
    progressDay2: null, // 用于存储plan_day_002的数据
    isLoadingDay2: false,

    planItemIdDayX: 'plan_day_00X', // 替换为一个不存在或未完成的plan_day_ID
    progressDayX: null,
    isLoadingDayX: false,

    // 来自你提供的 plan_day_002 完整数据的模拟，用于前端直接测试组件UI
    mockProgressDataDay2: {
      day: 2,
      learnCompleted: true,
      practiceWordCompleted: true,
      practiceStoryCompleted: true,
      reviewKnownWordCompleted: true,
      reviewPronunciationWordCompleted: true,
      quizCompleted: true,
    },
    mockProgressDataIncomplete: {
      day: 3,
      learnCompleted: true,
      practiceWordCompleted: true,
      practiceStoryCompleted: false,
      reviewKnownWordCompleted: false,
      reviewPronunciationWordCompleted: true,
      quizCompleted: false,
    }
  },

  onLoad: function (options) {
    this.fetchProgress(this.data.planItemIdDay2, 'progressDay2', 'isLoadingDay2');
    // 你可以添加更多planItemId的测试
    // this.fetchProgress(this.data.planItemIdDayX, 'progressDayX', 'isLoadingDayX');
  },

  fetchProgress: function(planItemId, dataKey, loadingKey) {
    if (!planItemId || planItemId.includes('00X')) {
      console.warn('Invalid planItemId for fetch:', planItemId);
      // 对于无效ID，可以设置一个默认的未完成状态或直接返回
      this.setData({
        [dataKey]: {
          day: parseInt(planItemId.match(/_(\d+)$/)?.[1], 10) || 0,
          learnCompleted: false,
          practiceWordCompleted: false,
          practiceStoryCompleted: false,
          reviewKnownWordCompleted: false,
          reviewPronunciationWordCompleted: false,
          quizCompleted: false,
        },
        [loadingKey]: false
      });
      return;
    }

    this.setData({ [loadingKey]: true });
    wx.cloud.callFunction({
      name: 'duo_abc_record_get_progress',
      data: {
        planItemId: planItemId
      },
      success: res => {
        console.log(`Cloud function result for ${planItemId}:`, res);
        if (res.result && res.result.errCode === 0) {
          this.setData({
            [dataKey]: res.result.progress,
          });
        } else {
          console.error(`Failed to fetch progress for ${planItemId}:`, res.result.errMsg);
          // 可以设置一个错误状态或默认空状态
           this.setData({
            [dataKey]: { // 设置一个默认的空状态或错误状态
                day: parseInt(planItemId.match(/_(\d+)$/)?.[1], 10) || 0,
                learnCompleted: false, practiceWordCompleted: false, practiceStoryCompleted: false,
                reviewKnownWordCompleted: false, reviewPronunciationWordCompleted: false, quizCompleted: false,
            },
          });
        }
      },
      fail: err => {
        console.error(`Cloud function call failed for ${planItemId}:`, err);
         this.setData({
            [dataKey]: { // 设置一个默认的空状态或错误状态
                day: parseInt(planItemId.match(/_(\d+)$/)?.[1], 10) || 0,
                learnCompleted: false, practiceWordCompleted: false, practiceStoryCompleted: false,
                reviewKnownWordCompleted: false, reviewPronunciationWordCompleted: false, quizCompleted: false,
            },
          });
      },
      complete: () => {
        this.setData({ [loadingKey]: false });
      }
    })
  },

  // 按钮触发获取 plan_day_002 数据
  getPlanDay002Data: function() {
    this.fetchProgress(this.data.planItemIdDay2, 'progressDay2', 'isLoadingDay2');
  },
  
  // 按钮触发获取 plan_day_00X (假设为plan_day_003) 数据
  getPlanDay003Data: function() {
    this.fetchProgress('plan_day_003', 'progressDayX', 'isLoadingDayX');
  }
})