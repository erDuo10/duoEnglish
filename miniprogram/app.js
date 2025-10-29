const cacheHelper = require('./utils/cacheHelper.js');
const dataHelper = require('./utils/dataHelper.js');
const cloudConfig = require('./config/cloudConfig.js');

App({
  onLaunch: function () {
    // 创建一个全局的 Promise，用于标识云服务是否初始化完成
    this.cloudReadyPromise = new Promise(resolve => {
      if (!wx.cloud) {
        console.error("请使用 2.2.3 或以上的基础库以使用云能力");
        resolve(false); // 初始化失败
        return;
      }
      
      wx.cloud.init({
        traceUser: true,
      });

      this.globalData = this.globalData || {
          cloudReady: false,
          cloud: null,
          userInfo: null,
          isLoggedIn: false,
      };

      try {
        const cloud = new wx.cloud.Cloud({
          resourceAppid: cloudConfig.resourceAppid,
          resourceEnv: cloudConfig.resourceEnv,
        });

        cloud.init().then(() => {
          this.globalData.cloud = cloud;
          this.globalData.cloudReady = true;
          console.log('[App.js] 共享云环境初始化成功');
          resolve(true); // 初始化成功
        });

      } catch (error) {
        console.error('[App.js] 共享云环境初始化或用户初始化过程中发生严重错误:', error);
        wx.showModal({
            title: '初始化失败',
            content: '应用启动遇到问题，部分功能可能无法正常使用。请尝试关闭小程序后重新进入。',
            showCancel: false
        });
        resolve(false); // 初始化失败
      }
    });
  },

  globalData: {
    cloudReady: false,
    cloud: null,
    userInfo: null,
    isLoggedIn: false,
  },

  async callCloudFunction(options) {
    const app = this;

    // 1. 直接等待云环境初始化完成
    const cloudReady = await app.cloudReadyPromise;

    // 2. 检查初始化是否成功
    if (!cloudReady || !app.globalData.cloud) {
        console.error('[App.js] 云环境初始化失败，无法调用云函数:', options.name);
        if (options.showError !== false) {
            wx.showToast({ title: '网络服务异常', icon: 'none' });
        }
        return Promise.reject(new Error('云环境初始化失败'));
    }

    // 3. 云环境就绪，执行后续逻辑
    if (options.showLoading !== false) {
      wx.showLoading({
        title: options.loadingText || '加载中...',
        mask: true
      });
    }

    try {
        const res = await app.globalData.cloud.callFunction(options);
        
        if (options.showLoading !== false) {
            wx.hideLoading();
        }

        if (res.result && res.result.code !== undefined) {
            if (res.result.code !== 0) {
              if (options.showError !== false) {
                wx.showToast({
                  title: res.result.message || '操作失败',
                  icon: 'none',
                  duration: 2000
                });
              }
              return Promise.reject(res.result);
            }
            return res.result;
        }
        return res.result;
    } catch (err) {
        if (options.showLoading !== false) {
            wx.hideLoading();
        }
        if (options.showError !== false) {
            wx.showToast({
              title: err.message || '网络错误，请重试',
              icon: 'none',
              duration: 2000
            });
        }
        console.error('[App.js Cloud Function Call Error]', options.name, err);
        return Promise.reject(err);
    }
  },
});
