// pages/profile/profile.js
const dataHelper = require('../../../utils/dataHelper.js'); // 引入数据助手

const defaultComponentColors = { // 和组件内定义的颜色一致，用于图例
    incomplete: '#E0E0E0', // 灰色
    learn: '#2196F3',  // 蓝色
    practice: '#4CAF50',     // 绿色
    review: '#FF9800',    // 橙色
    quiz: '#9C27B0'       // 紫色
};


Page({
    data: {
        userInfo: null,              // 用户信息
        planId: null,                // 学习计划ID，从用户信息中获取
        allDaysProgress: [],         // 存储28天或指定天数的进度数据
        isLoading: true,             // 初始加载状态
        componentColors: defaultComponentColors, // 用于WXML中的图例
        // 新增：格式化后的学习时间数据
        formattedStudyTime: '0',     // 格式化后的学习时间数字
        studyTimeUnit: '分钟',       // 学习时间单位
    },

    onLoad: function (options) {
        // 页面加载时初始化用户信息并获取所有天数的学习进度
        this.initializeUserAndProgress();
    },

    onShow: function () {
        // 如果需要每次进入页面都刷新（比如从其他页面学习后返回）
        // 可以考虑在这里也调用 this.fetchAllDaysProgress();
        // 但要注意避免不必要的频繁刷新，可以加一个标记位判断是否需要刷新
        // this.fetchAllDaysProgress();
        console.log("Profile page onShow: Re-initializing user and progress.");
        this.initializeUserAndProgress();
    },

    // 下拉刷新
    onPullDownRefresh: function () {
        console.log("用户下拉刷新");
        this.fetchAllDaysProgress(true, () => {
            wx.stopPullDownRefresh(); // 数据加载完成后停止下拉刷新动画
        });
    },

    // 初始化用户信息并获取进度数据
    async initializeUserAndProgress() {
        try {
            this.setData({isLoading: true});

            // 首先获取用户信息
            const userInfo = await dataHelper.getUserInfo();
            if (!userInfo || !userInfo.learning_plan_id) {
                console.error('用户信息或学习计划ID不存在');
                wx.showToast({
                    title: '用户信息加载失败',
                    icon: 'error'
                });
                this.setData({
                    isLoading: false,
                    allDaysProgress: this.generateEmptyProgress(28)
                });
                return;
            }

            // 更新用户信息和计划ID
            this.setData({
                userInfo: userInfo,
                planId: userInfo.learning_plan_id
            });

            // 新增：格式化学习时间
            this.formatStudyTime(userInfo.statistics?.total_study_time || 0);

            // 获取所有天数的进度
            await this.fetchAllDaysProgress(false);

        } catch (error) {
            console.error('初始化用户信息和进度数据失败:', error);
            wx.showToast({
                title: '初始化失败',
                icon: 'error'
            });
            this.setData({
                isLoading: false,
                allDaysProgress: this.generateEmptyProgress(28)
            });
        }
    },

    // 新增：格式化学习时间的方法
    formatStudyTime: function (totalSeconds) {
        if (!totalSeconds || totalSeconds <= 0) {
            this.setData({
                formattedStudyTime: '0',
                studyTimeUnit: '分钟'
            });
            return;
        }

        const totalMinutes = Math.floor(totalSeconds / 60);

        if (totalMinutes < 60) {
            // 少于1小时，显示分钟
            this.setData({
                formattedStudyTime: totalMinutes.toString(),
                studyTimeUnit: '分钟'
            });
        } else {
            // 超过1小时，显示X小时Y分钟格式
            const hours = Math.floor(totalMinutes / 60);
            const minutes = totalMinutes % 60;

            if (minutes === 0) {
                this.setData({
                    formattedStudyTime: `${hours}`,
                    studyTimeUnit: '小时'
                });
            } else {
                this.setData({
                    formattedStudyTime: `${hours}小时${minutes}`,
                    studyTimeUnit: '分钟'
                });
            }
        }
    },

    // 获取所有天数的学习进度
    async fetchAllDaysProgress(forceRefresh = false, callback) {
        // 如果没有planId，先尝试获取用户信息
        if (!this.data.planId) {
            console.warn('planId不存在，尝试重新获取用户信息');
            await this.initializeUserAndProgress();
            return;
        }

        try {
            // 显示加载状态
            if (!this.data.isLoading && typeof callback === 'undefined') {
                wx.showNavigationBarLoading(); // 导航栏显示加载动画
            } else if (typeof callback === 'undefined') {
                this.setData({isLoading: true});
            }

            console.log(`开始获取计划 ${this.data.planId} 的所有天数进度，强制刷新: ${forceRefresh}`);

            // 使用dataHelper统一接口获取进度数据
            const progressList = await dataHelper.getLearningProgressAllDays(
                this.data.planId,
                28,
                forceRefresh
            );

            console.log('获取到的进度数据:', progressList);

            // 更新页面数据
            this.setData({
                allDaysProgress: progressList || this.generateEmptyProgress(28)
            });

        } catch (error) {
            console.error('获取所有天数进度失败:', error);
            wx.showToast({
                title: '加载进度失败',
                icon: 'error'
            });
            // 即使失败，也给一个默认的空进度列表
            this.setData({
                allDaysProgress: this.generateEmptyProgress(28)
            });
        } finally {
            // 隐藏加载状态
            this.setData({isLoading: false});
            wx.hideNavigationBarLoading(); // 隐藏导航栏加载动画

            if (typeof callback === 'function') {
                callback(); // 执行回调，例如停止下拉刷新
            }
        }
    },

    // 生成指定天数的空进度数据（全灰色）
    generateEmptyProgress: function (totalDays) {
        let emptyList = [];
        for (let i = 1; i <= totalDays; i++) {
            const dayNumberPadded = String(i).padStart(3, '0');
            emptyList.push({
                day: i,
                _planItemIdInternal: `plan_day_${dayNumberPadded}`,
                learnCompleted: false,
                practiceWordCompleted: false,
                practiceStoryCompleted: false,
                reviewKnownWordCompleted: false,
                reviewPronunciationWordCompleted: false,
                quizCompleted: false,
            });
        }
        return emptyList;
    },

    // 跳转到学习页面
    navigateToLearning: function () {
        // 跳转到学习页面，根据你的项目路由配置
        wx.switchTab({ // 假设学习页是 Tab 页
            url: '/pages/learn/learn'
        });
        // 或者 wx.navigateTo({ url: '/pages/courseList/courseList' });
    },

    // 手动刷新进度数据
    async refreshProgress() {
        console.log('手动刷新进度数据');
        await this.fetchAllDaysProgress(true);
    }
})
