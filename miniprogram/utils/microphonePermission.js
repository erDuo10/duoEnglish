/**
 * 麦克风权限管理工具
 * 统一处理小程序中所有录音功能的权限申请和管理
 */

class MicrophonePermission {
  constructor() {
    // 权限状态缓存，避免频繁调用系统API
    this.permissionCache = null;
    this.cacheExpireTime = 0;
    this.CACHE_DURATION = 30000; // 缓存30秒
  }

  /**
   * 检查麦克风权限状态
   * @returns {Promise<string>} 权限状态：'authorized' | 'denied' | 'not determined'
   */
  async checkPermissionStatus() {
    try {
      // 检查缓存是否有效
      const now = Date.now();
      if (this.permissionCache && now < this.cacheExpireTime) {
        console.log('使用权限状态缓存:', this.permissionCache);
        return this.permissionCache;
      }

      // 获取当前权限设置
      const settings = await this.getSettings();
      const recordAuth = settings.authSetting['scope.record'];
      
      let status;
      if (recordAuth === true) {
        status = 'authorized'; // 已授权
      } else if (recordAuth === false) {
        status = 'denied'; // 已拒绝
      } else {
        status = 'not determined'; // 未确定（首次申请）
      }

      // 更新缓存
      this.permissionCache = status;
      this.cacheExpireTime = now + this.CACHE_DURATION;
      
      console.log('麦克风权限状态:', status);
      return status;
    } catch (error) {
      console.error('检查麦克风权限状态失败:', error);
      return 'denied'; // 出错时默认为拒绝状态
    }
  }

  /**
   * 获取系统设置（Promise化）
   * @returns {Promise<object>} 设置对象
   */
  getSettings() {
    return new Promise((resolve, reject) => {
      wx.getSetting({
        success: resolve,
        fail: reject
      });
    });
  }

  /**
   * 申请麦克风权限（仅首次有效）
   * @returns {Promise<boolean>} 是否授权成功
   */
  async requestPermission() {
    return new Promise((resolve, reject) => {
      console.log('开始申请麦克风权限...');
      
      wx.authorize({
        scope: 'scope.record',
        success: () => {
          console.log('麦克风权限申请成功');
          // 清除缓存，强制下次重新检查
          this.clearCache();
          resolve(true);
        },
        fail: (error) => {
          console.log('麦克风权限申请被拒绝:', error);
          // 清除缓存，强制下次重新检查
          this.clearCache();
          resolve(false);
        }
      });
    });
  }

  /**
   * 显示权限引导弹窗
   * 引导用户手动开启麦克风权限
   */
  showPermissionGuide() {
    wx.showModal({
      title: '需要麦克风权限',
      content: '录音功能需要使用麦克风权限，请按以下步骤开启：\n\n1. 点击右上角"..."菜单\n2. 选择"设置"\n3. 开启"麦克风"权限\n4. 返回小程序重新尝试',
      showCancel: true,
      cancelText: '取消',
      confirmText: '去设置',
      success: (res) => {
        if (res.confirm) {
          // 用户点击"去设置"，打开设置页面
          this.openSettingsPage();
        } else {
          console.log('用户取消了权限设置');
        }
      }
    });
  }

  /**
   * 打开小程序设置页面
   */
  openSettingsPage() {
    wx.openSetting({
      success: (res) => {
        console.log('设置页面返回结果:', res.authSetting);
        // 清除缓存，用户可能已经修改了权限设置
        this.clearCache();
        
        // 检查用户是否开启了麦克风权限
        if (res.authSetting['scope.record']) {
          wx.showToast({
            title: '权限已开启',
            icon: 'success',
            duration: 2000
          });
        } else {
          wx.showToast({
            title: '权限仍未开启',
            icon: 'none',
            duration: 2000
          });
        }
      },
      fail: (error) => {
        console.error('打开设置页面失败:', error);
        wx.showToast({
          title: '打开设置失败',
          icon: 'none',
          duration: 2000
        });
      }
    });
  }

  /**
   * 检查并申请麦克风权限（主要方法）
   * @returns {Promise<boolean>} 是否有权限使用录音功能
   */
  async checkAndRequestPermission() {
    try {
      const status = await this.checkPermissionStatus();
      
      switch (status) {
        case 'authorized':
          // 已有权限，直接返回成功
          console.log('麦克风权限已授权，可以开始录音');
          return true;
          
        case 'not determined':
          // 首次申请，弹出系统权限对话框
          console.log('首次申请麦克风权限');
          const granted = await this.requestPermission();
          if (granted) {
            return true;
          } else {
            // 用户拒绝了首次申请，显示引导
            this.showPermissionGuide();
            return false;
          }
          
        case 'denied':
          // 权限已被拒绝，无法再次弹出系统对话框，显示引导
          console.log('麦克风权限已被拒绝，显示设置引导');
          this.showPermissionGuide();
          return false;
          
        default:
          console.error('未知的权限状态:', status);
          return false;
      }
    } catch (error) {
      console.error('检查和申请麦克风权限失败:', error);
      wx.showToast({
        title: '权限检查失败',
        icon: 'none',
        duration: 2000
      });
      return false;
    }
  }

  /**
   * 快速检查是否有麦克风权限（不申请）
   * @returns {Promise<boolean>} 是否有权限
   */
  async hasPermission() {
    const status = await this.checkPermissionStatus();
    return status === 'authorized';
  }

  /**
   * 清除权限状态缓存
   * 在权限状态可能发生变化时调用
   */
  clearCache() {
    this.permissionCache = null;
    this.cacheExpireTime = 0;
    console.log('权限状态缓存已清除');
  }

  /**
   * 智能清除权限缓存 - 只在必要时清除
   * @param {string} reason 清除原因
   */
  smartClearCache(reason = 'unknown') {
    // 只在特定情况下清除缓存
    let shouldClear = [
      'permission_changed',  // 权限状态改变
      'settings_return',     // 从设置页面返回
      'manual_clear'         // 手动清除
    ].includes(reason);

    // app_resume 只在缓存过期时才清除
    if (reason === 'app_resume') {
      const now = Date.now();
      if (this.permissionCache && now < this.cacheExpireTime) {
        console.log(`跳过缓存清除 - app_resume时缓存仍有效，剩余时间: ${Math.round((this.cacheExpireTime - now) / 1000)}秒`);
        return;
      }
      shouldClear = true;
    }

    if (shouldClear) {
      this.permissionCache = null;
      this.cacheExpireTime = 0;
      console.log(`权限状态缓存已清除 - 原因: ${reason}`);
    } else {
      console.log(`跳过缓存清除 - 原因不符合条件: ${reason}`);
    }
  }

  /**
   * 快速权限检查 - 不显示loading，用于快速状态检查
   * @returns {Promise<boolean>} 是否有权限
   */
  async quickCheckPermission() {
    try {
      const hasPermission = await this.checkAndRequestPermission();
      return hasPermission;
    } catch (error) {
      console.error('快速权限检查失败:', error);
      return false;
    }
  }

  /**
   * 显示权限相关的错误提示
   * @param {string} message 自定义错误信息
   */
  showPermissionError(message = '录音功能需要麦克风权限') {
    wx.showToast({
      title: message,
      icon: 'none',
      duration: 3000
    });
  }

  /**
   * 在录音开始前的统一检查方法
   * 包含完整的用户提示和错误处理
   * @param {string} feature 功能名称，用于个性化提示
   * @returns {Promise<boolean>} 是否可以开始录音
   */
  async checkBeforeRecording(feature = '录音') {
    console.log(`准备开始${feature}，检查麦克风权限...`);
    
    // 显示检查中的提示
    wx.showLoading({
      title: '检查权限中...',
      mask: true
    });

    try {
      const hasPermission = await this.checkAndRequestPermission();
      wx.hideLoading();
      
      if (hasPermission) {
        console.log(`${feature}权限检查通过，可以开始录音`);
        return true;
      } else {
        console.log(`${feature}权限检查失败，无法录音`);
        this.showPermissionError(`${feature}需要麦克风权限才能正常使用`);
        return false;
      }
    } catch (error) {
      wx.hideLoading();
      console.error(`${feature}权限检查出错:`, error);
      this.showPermissionError(`${feature}权限检查失败，请重试`);
      return false;
    }
  }
}

// 创建单例实例
const microphonePermission = new MicrophonePermission();

// 导出实例和类（支持不同的使用方式）
module.exports = {
  // 单例实例（推荐使用）
  instance: microphonePermission,
  
  // 主要方法的快捷访问
  checkAndRequestPermission: () => microphonePermission.checkAndRequestPermission(),
  hasPermission: () => microphonePermission.hasPermission(),
  checkBeforeRecording: (feature) => microphonePermission.checkBeforeRecording(feature),
  showPermissionGuide: () => microphonePermission.showPermissionGuide(),
  clearCache: () => microphonePermission.clearCache(),
  smartClearCache: (reason) => microphonePermission.smartClearCache(reason),
  quickCheckPermission: () => microphonePermission.quickCheckPermission(),
  
  // 类本身（如果需要创建多个实例）
  MicrophonePermission
};
