// components/duo-learning-progress-day/duo-learning-progress-day.js
Component({
  properties: {
    size: {
      type: String,
      value: 'default' // 可选值: 'default', 'small'
    },
    progressData: {
      type: Object,
      value: {
        day: 0,
        learnCompleted: false,
        practiceWordCompleted: false,
        practiceStoryCompleted: false,
        reviewKnownWordCompleted: false,
        reviewPronunciationWordCompleted: false,
        quizCompleted: false,
      },
      observer: function(newVal) {
        // 可以在这里做一些数据变化时的额外处理，如果需要
        // console.log('Progress data changed:', newVal);
      }
    },
    colors: { // 可配置的颜色
      type: Object,
      value: {
        incomplete: '#E0E0E0', // 灰色
        learn: '#2196F3',  // 蓝色
        practice: '#4CAF50',     // 绿色
        review: '#FF9800',    // 橙色
        quiz: '#9C27B0'       // 紫色
      }
    }
  },

  data: {
    // 可以在这里定义组件内部的私有数据
  },

  methods: {
    // 可以在这里定义组件的方法
  }
})