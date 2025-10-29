// components/progress-bar/index.js
Component({
  properties: {
    value: {
      type: Number,
      value: 0,
      observer: function(newVal) {
        this.updatePercentage();
      }
    },
    max: {
      type: Number,
      value: 100,
      observer: function(newVal) {
        this.updatePercentage();
      }
    },
    label: {
      type: String,
      value: ''
    },
    showInfo: {
      type: Boolean,
      value: true
    },
    color: {
      type: String,
      value: '#07C160'
    },
    backgroundColor: {
      type: String,
      value: '#E0E0E0'
    },
    height: {
      type: Number,
      value: 16
    },
    radius: {
      type: Number,
      value: 8
    },
    showMilestones: {
      type: Boolean,
      value: false
    },
    milestones: {
      type: Array,
      value: []
    }
  },
  
  data: {
    percentage: 0
  },
  
  lifetimes: {
    attached() {
      this.updatePercentage();
    }
  },
  
  methods: {
    updatePercentage() {
      const { value, max } = this.properties;
      const percentage = (value / max) * 100;
      this.setData({
        percentage: percentage > 100 ? 100 : percentage
      });
    },
    
    // 点击进度条事件
    onProgressBarTap(e) {
      if (!this.properties.interactive) return;
      
      const rect = e.currentTarget.getBoundingClientRect();
      const { left, width } = rect;
      const clickPosition = e.clientX - left;
      const percentage = (clickPosition / width) * 100;
      const newValue = Math.round((percentage / 100) * this.properties.max);
      
      this.setData({
        value: newValue
      });
      
      this.triggerEvent('change', { value: newValue });
    }
  }
});