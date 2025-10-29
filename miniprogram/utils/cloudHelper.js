/**
 * 云函数调用封装
 */

// const app = getApp(); // - 移除顶层 app 声明

/**
 * 调用云函数的封装方法 - 直接委托给 app.callCloudFunction
 * @param {String} name - 云函数名称
 * @param {Object} data - 传递的参数
 * @param {Object} options - 配置项 (会传递给 app.callCloudFunction)
 *   - showLoading: 是否显示加载中 (默认true)
 *   - loadingText: 加载提示文字 (默认'加载中...')
 *   - showError: 是否显示错误信息 (默认true)
 *   - preserveCode: 是否保留云函数返回的原始 code (默认false)
 *   - ... 其他 app.callCloudFunction 可能支持的选项
 * @returns {Promise} 返回云函数结果 (由 app.callCloudFunction 处理)
 */
async function callFunction(name, data = {}, options = {}) {
    const app = getApp(); // + 在函数内部获取 app 实例
    if (!app || typeof app.callCloudFunction !== 'function') {
        console.error(`[cloudHelper] callFunction (${name}): App instance or app.callCloudFunction is not available.`);
        // 根据实际需求决定是抛出错误还是返回一个表示失败的 Promise
        return Promise.reject({
            message: '小程序环境异常，无法调用云函数',
            code: -1000, // 自定义错误码
            source: 'cloudHelper.callFunction.app_not_ready'
        });
    }

    const finalOptions = {
        name: name,
        data: data,
        ...options
    };
    return app.callCloudFunction(finalOptions);
}

/**
 * 用户模块云函数
 */
const userApi = {
    /**
     * 统一的获取或初始化用户学习信息的接口。
     * 此方法调用推荐的 `duo_abc_user_get_init_once` 云函数。
     * @param {Object} [clientProvidedUserInfo={}] - 可选。前端通过 wx.getUserProfile 等获取到的用户昵称、头像等。
     *                                             云函数将尝试使用这些信息进行新用户初始化。
     * @returns {Promise<Object>} 用户信息对象 (如果成功)。
     * @throws {Error} 如果操作失败或云函数返回错误 (由 callFunction 抛出)。
     */
    initUserLearningInfo: async (clientProvidedUserInfo = {}) => {
        try {
            console.log('[cloudHelper] 调用 duo_abc_user_get_init_once, 携带的用户参数:', clientProvidedUserInfo);
            const result = await callFunction(
                'duo_abc_user_get_init_once', 
                { userInfo: clientProvidedUserInfo }, 
                { 
                    // loadingText: '加载用户信息...', // 根据调用场景决定是否显示
                    // showLoading: true,           // 默认由 callFunction 处理，页面级调用时可覆盖
                    showError: false              // 关键：对于游客获取用户信息失败是预期行为，不应弹出错误提示
                }
            );

            // callFunction 内部已处理 code !== 0 的情况 (会 reject Promise)
            // 因此，如果执行到这里，说明 code === 0
            if (result && result.data) { // 确保 result.data 存在
                console.log('[cloudHelper] duo_abc_user_get_init_once 成功:', result.data);
                return result.data; // 直接返回 data 部分
            } else {
                // 理论上 callFunction 会在 code !== 0 时 reject，较难到这里
                // 但为防御性编程，处理 result.data 不存在的情况
                const errorMessage = '获取/初始化用户信息成功，但云函数返回数据格式不正确。';
                console.error('[cloudHelper] duo_abc_user_get_init_once 返回数据异常. Result:', result, 'Error Message:', errorMessage);
                throw new Error(errorMessage); // 抛出错误，让上层捕获
            }
        } catch (error) {
            // 捕获 callFunction reject 的错误，或本函数内其他错误
            console.error('[cloudHelper] initUserLearningInfo 执行过程中发生错误:', error);
            // 向调用方（通常是页面JS）重新抛出错误，以便页面层可以进行错误处理
            throw error; 
        }
    }
};

/**
 * 学习计划模块云函数
 */
const planApi = {
    // 获取完整学习计划
    getAllPlans: () => {
        return callFunction('duo_abc_plan_get_all');
    },
    
    // 获取学习计划及其所有每日任务
    getPlanItems: (planId) => {
        return callFunction('duo_abc_plan_get_items', { planId });
    },
    
    // 获取每日学习任务
    getDailyTask: (planId, day) => {
        return callFunction('duo_abc_plan_get_daily', { planId, day });
    }
};

/**
 * 学习内容模块云函数
 */
const contentApi = {
    // 获取拼读规则
    getPhonics: (options = {}) => {
        return callFunction('duo_abc_content_get_phonics', options);
    },
    
    // 获取单词列表
    getWords: (options = {}) => {
        return callFunction('duo_abc_content_get_words', options);
    },
    
    // 获取故事列表
    getStories: (options = {}) => {
        return callFunction('duo_abc_content_get_stories', options);
    },

    // (新增) 获取测验列表
    getQuizzes: (options = {}) => {
        return callFunction('duo_abc_content_get_quizzes', options);
    }
};

/**
 * 学习记录模块云函数
 */
const recordApi = {
    // 保存学习测验记录
    saveRecord: (data) => {
        // 参数: { contentType, contentId, learningType?, duration?, score?, correctCount?, totalCount?, answers?, quizTitle? }
        // 确保调用时传递了必要的参数
        return callFunction('duo_abc_record_save', data, { showLoading: false, loadingText: '保存中...' }); // 提交时可以考虑显示 loading
    },

    // 获取历史记录 (列表或详情)
    getHistory: (options = {}) => {
        // options 可能包含:
        // - recordId: string (获取单条详情)
        // - contentType: string (列表过滤)
        // - limit: number (列表分页)
        // - skip: number (列表分页)
        // - brief: boolean (列表只获取简要信息)
        console.log('cloudHelper getHistory called with options:', options); // 添加日志方便调试
        return callFunction('duo_abc_record_get_history', options); // 直接传递 options 即可
    },

    // 新增：获取单个计划项的学习进度
    getProgress: (planItemId) => {
        // 参数: planItemId - 计划项ID，例如 'plan_day_001'
        if (!planItemId) {
            console.error('[cloudHelper] getProgress: planItemId is required');
            return Promise.reject(new Error('planItemId 是必需参数'));
        }
        return callFunction('duo_abc_record_get_progress', { planItemId }, {
            showLoading: false, // 进度查询通常很快，不需要显示loading
            showError: true // 显示查询失败的错误
        });
    },

    // 新增：获取整个计划所有天数的学习进度
    getProgressAllDays: (planId, totalDays = 28) => {
        // 参数: 
        // - planId: 计划ID
        // - totalDays: 总天数，默认28天
        if (!planId) {
            console.error('[cloudHelper] getProgressAllDays: planId is required');
            return Promise.reject(new Error('planId 是必需参数'));
        }
        return callFunction('duo_abc_record_get_progress_all_days', { planId, totalDays }, {
            showLoading: true, // 查询所有天数可能需要时间，显示loading
            loadingText: '加载学习进度...',
            showError: true // 显示查询失败的错误
        });
    }
};

/**
 * (新增) 语音识别 (ASR) 相关云函数
 */
const asrApi = {
    /**
     * 调用云函数生成腾讯云 ASR WebSocket 连接所需的签名
     * @param {Object} data - 包含待签名字符串的对象
     * @param {string} data.signStr - 由 asr.min.js 生成的待签名源串
     * @returns {Promise<{code: number, message: string, data?: {signature: string}}>}
     */
    generateSignature: (data) => {
        // 调用新创建的云函数
        return callFunction('duo_abc_generate_asr_signature', data, {
            showLoading: false, // 签名过程通常很快，不需要显示 loading
            showError: true // 显示签名错误信息
        });
    }
};

/**
 * (新增) 智聆口语评测 (SOE) 相关云函数
 */
const soeApi = {
    /**
     * 调用云函数获取腾讯云 SOE 服务所需的临时安全凭证 (STS Token)
     * @returns {Promise<object>} 返回 STS GetFederationToken 接口的原始结果，
     *                          或者包含 code, message, data 的封装结果 (取决于 callFunction 实现)
     *                          成功的原始结果中应包含 Credentials: { TmpSecretId, TmpSecretKey, Token }
     */
    getSoeToken: () => {
        // 调用获取 SOE Token 的云函数
        return callFunction('duo_abc_get_soe_token', {}, {
            showLoading: false, // 获取 Token 过程通常很快
            showError: true, // 显示获取 Token 的错误
            // 注意：这里需要确保 callFunction 返回的结构能被前端正确处理
            // 如果云函数直接返回 STS 的结果，这里也应该直接返回
            // 如果 callFunction 做了封装，要确保封装后的 data 包含 STS 结果
        });
    }
};

/**
 * (新增) 复习模块云函数
 */
const reviewApi = {
    /**
     * 调用云函数生成发音复习任务列表
     * @returns {Promise<{code: number, message: string, data?: Array<object>}>}
     *          data 中包含生成的复习任务项数组，每个任务项结构如云函数中定义
     */
    getReviewTasks: () => {
        // 调用新创建的云函数
        return callFunction('duo_abc_review_gen', {}, {
            showLoading: true, // 获取任务列表可能需要时间，显示 loading
            loadingText: '生成复习任务...',
            showError: true // 显示获取任务失败的错误
        });
    }
    // 未来可能添加其他复习相关的 API，例如更新复习进度等
};

/**
 * (新增) 发音练习模块云函数
 */
const practiceApi = {
    /**
     * 获取发音练习任务列表
     * @param {Object} data - 参数对象，例如 { currentDay: 1 }
     * @returns {Promise<{code: number, message: string, data?: Array<object>}>}
     */
    getPracticeItems: (data = {}) => {
        return callFunction('duo_abc_practice_get_items', data, {
            showLoading: true, // 调用时显示加载提示
            loadingText: '加载练习列表...', // 加载提示文字
            showError: true // 调用失败时显示错误提示
        });
    }
};

module.exports = {
    userApi,
    planApi,
    contentApi,
    recordApi,
    asrApi,
    soeApi,
    reviewApi,
    practiceApi
}; 