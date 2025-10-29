// pages/statistics/index/index.js
Page({

  /**
   * 页面的初始数据
   */
  data: {
    stats: {
      totalDays: 7,
      totalHours: 3.5,
      masteredWords: 42
    },
    heatmapData: [],
    progress: {
      phonics: {
        completed: 12,
        total: 28,
        percentage: 43
      },
      words: {
        completed: 42,
        total: 120,
        percentage: 35
      },
      stories: {
        completed: 5,
        total: 28,
        percentage: 18
      },
      conversations: {
        completed: 3,
        total: 14,
        percentage: 21
      }
    }
  },

  /**
   * 生成热力图数据
   */
  generateHeatmapData() {
    const colors = ['#e5e9f2', '#c0d3ff', '#7ba2ff', '#4285f4'];
    const data = [];
    
    // 生成7列4行的热力图数据
    for (let row = 0; row < 4; row++) {
      for (let col = 0; col < 7; col++) {
        // 第一行全部为深色，表示活跃学习
        if (row === 0) {
          data.push({
            color: colors[3]
          });
        } 
        // 第二行为中等活跃
        else if (row === 1) {
          data.push({
            color: colors[2]
          });
        }
        // 第三行为低活跃
        else if (row === 2) {
          data.push({
            color: colors[1]
          });
        }
        // 第四行为最低活跃或无活跃
        else {
          data.push({
            color: colors[0]
          });
        }
      }
    }
    
    return data;
  },

  /**
   * 获取用户学习统计数据
   */
  fetchStatisticsData() {
    // 实际应用中，这里应该从服务器获取数据
    // 这里使用模拟数据
    
    // 生成热力图数据
    const heatmapData = this.generateHeatmapData();
    
    this.setData({
      heatmapData
    });
  },

  /**
   * 生命周期函数--监听页面加载
   */
  onLoad(options) {
    this.fetchStatisticsData();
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
    // 每次显示页面时刷新数据
    this.fetchStatisticsData();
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

  },

  /**
   * 页面相关事件处理函数--监听用户下拉动作
   */
  onPullDownRefresh() {
    // 下拉刷新时重新获取数据
    this.fetchStatisticsData();
    wx.stopPullDownRefresh();
  },

  /**
   * 页面上拉触底事件的处理函数
   */
  onReachBottom() {

  },

  /**
   * 用户点击右上角分享
   */
  onShareAppMessage() {
    return {
      title: '我的英语学习统计',
      path: '/pages/statistics/index/index'
    };
  }
})