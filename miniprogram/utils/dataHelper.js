const cacheHelper = require('./cacheHelper.js');
const cloudHelper = require('./cloudHelper.js');

// +++ 定义临时链接建议有效时长常量 (例如：23小时30分钟) +++
const TEMP_LINK_VALID_DURATION = (23 * 60 + 30) * 60 * 1000; // 23小时30分钟，以毫秒为单位

/**
 * 内部辅助：获取并转换云文件临时链接
 * @param {string} cloudPath - 云存储路径 (cloud://...)
 * @returns {Promise<string>} 解析为临时访问链接的Promise，失败则返回原始路径或空字符串
 */
async function resolveCloudFileURL(cloudPath) {
    const app = getApp();
    if (!cloudPath || typeof cloudPath !== 'string' || !cloudPath.startsWith('cloud://')) {
        return cloudPath;
    }

    const isGuest = !app.globalData.userInfo || !app.globalData.userInfo.open_id;

    console.log('[DataHelper] resolveCloudFileURL: isGuest:', isGuest);

    try {
        let result;
        if (isGuest) {
            // 对于游客，调用代理云函数。
            // 这个云函数必须在云开发控制台设置为"所有用户可访问"。
            const proxyResult = await app.callCloudFunction({
                name: 'duo_abc_get_temp_links',
                data: { fileList: [cloudPath] },
                showError: false
            });
            result = proxyResult.data; // 代理函数返回的 data 结构为 { fileList: [...] }
        } else {
            // 对于已登录用户，使用现有的方法。
            const env = app.globalData.cloud;
            if (!env) {
                console.error('[DataHelper] resolveCloudFileURL: Logged-in user cloud env not ready.');
                return '';
            }
            result = await env.getTempFileURL({ fileList: [cloudPath] });
        }

        if (result && result.fileList && result.fileList[0] && result.fileList[0].tempFileURL) {
            return result.fileList[0].tempFileURL;
        }

        console.error('[DataHelper] resolveCloudFileURL: Failed to get temp URL from response.', result ? (result.fileList ? result.fileList[0] : 'no fileList') : 'no result');
        return '';
    } catch (error) {
        console.error(`[DataHelper] resolveCloudFileURL for ${cloudPath} failed:`, error);
        return '';
    }
}

/**
 * 批量解析数据项中的云文件链接 (辅助 fetchDataWithCache 中的缓存刷新逻辑)
 * @param {Array<Object>} items - 数据对象数组 (会被原地修改)
 * @param {Array<string>} urlDbFieldKeys - 包含原始 cloud:// 路径的字段名数组, e.g., ['audioUrlDB', 'imageUrlDB']
 * @returns {Promise<boolean>} 返回 true 表示成功（至少尝试过），false 表示因环境问题未执行
 */
async function batchRefreshTempLinksInItems(items, urlDbFieldKeys) {
    if (!items || items.length === 0 || !urlDbFieldKeys || urlDbFieldKeys.length === 0) {
        return true; // 没有可处理的数据或字段，视为"成功"
    }

    const app = getApp();
    const cloudPathsToRefresh = [];
    // 记录每个路径对应哪个 item 的哪个 Url 字段 (注意：不是 UrlDB 字段)
    const pathToItemFieldUpdateMap = [];

    items.forEach((item, itemIndex) => {
        urlDbFieldKeys.forEach(dbKey => {
            const originalCloudPath = item[dbKey];
            const targetUrlKey = dbKey.replace('DB', ''); // e.g., audioUrlDB -> audioUrl

            if (originalCloudPath && typeof originalCloudPath === 'string' && originalCloudPath.startsWith('cloud://')) {
                cloudPathsToRefresh.push(originalCloudPath);
                pathToItemFieldUpdateMap.push({ itemIndex, targetUrlKey, originalCloudPath });
            }
        });
    });

    if (cloudPathsToRefresh.length === 0) {
        return true;
    }

    const uniqueCloudPaths = [...new Set(cloudPathsToRefresh)];
    console.log('[DataHelper] Batch refreshing temp links for:', uniqueCloudPaths);

    try {
        const isGuest = !app.globalData.userInfo || !app.globalData.userInfo.open_id;
        let result;

        if (isGuest) {
            // 对于游客，调用代理云函数
            const proxyResult = await app.callCloudFunction({
                name: 'duo_abc_get_temp_links',
                data: { fileList: uniqueCloudPaths },
                showError: false
            });
            result = proxyResult.data;
        } else {
            // 对于已登录用户
            const env = app.globalData.cloud;
            if (!env) {
                console.error('[DataHelper] batchRefreshTempLinksInItems: Cloud environment not available.');
                pathToItemFieldUpdateMap.forEach(mappingInfo => {
                    items[mappingInfo.itemIndex][mappingInfo.targetUrlKey] = '';
                });
                return false;
            }
            result = await env.getTempFileURL({ fileList: uniqueCloudPaths });
        }

        const newExpiresAt = Date.now() + TEMP_LINK_VALID_DURATION;

        if (result && result.fileList && result.fileList.length > 0) {
            const resolvedUrlMap = new Map();
            result.fileList.forEach(fileInfo => {
                if (fileInfo.status === 0 && fileInfo.tempFileURL) {
                    resolvedUrlMap.set(fileInfo.fileID, fileInfo.tempFileURL);
                } else {
                    console.warn(`[DataHelper] batchRefreshTempLinksInItems: Failed to get temp URL for ${fileInfo.fileID}`);
                    resolvedUrlMap.set(fileInfo.fileID, ''); // 解析失败的给空链接
                }
            });

            pathToItemFieldUpdateMap.forEach(mappingInfo => {
                const newTempUrl = resolvedUrlMap.get(mappingInfo.originalCloudPath);
                if (newTempUrl !== undefined) {
                    items[mappingInfo.itemIndex][mappingInfo.targetUrlKey] = newTempUrl;
                }
                // 更新整个 item 的顶层 expiresAt
                items[mappingInfo.itemIndex].expiresAt = newExpiresAt;
            });
        } else {
             console.error('[DataHelper] batchRefreshTempLinksInItems: getTempFileURL returned empty or invalid fileList.');
             pathToItemFieldUpdateMap.forEach(mappingInfo => {
                items[mappingInfo.itemIndex][mappingInfo.targetUrlKey] = '';
                items[mappingInfo.itemIndex].expiresAt = newExpiresAt; // 即使失败也更新过期时间，避免短时重复尝试
            });
        }
        return true;
    } catch (error) {
        console.error('[DataHelper] batchRefreshTempLinksInItems failed:', error);
        const newExpiresAtOnError = Date.now() + TEMP_LINK_VALID_DURATION;
        pathToItemFieldUpdateMap.forEach(mappingInfo => {
            items[mappingInfo.itemIndex][mappingInfo.targetUrlKey] = '';
            items[mappingInfo.itemIndex].expiresAt = newExpiresAtOnError;
        });
        return true; // 即使异常也认为"尝试过了"并更新了时间戳
    }
}

/**
 * 核心通用数据获取逻辑
 * @param {Object} config - 配置对象
 * @param {string} config.cacheKey - 缓存键
 * @param {Function} config.fetchFn - 执行实际数据拉取 (调用cloudHelper) 的异步函数，它应直接返回云函数结果中的 data 部分 (或已处理好的数据)
 * @param {Array} [config.fetchParams=[]] - 传递给 fetchFn 的参数数组
 * @param {Function} [config.processFn] - （可选）对 fetchFn 返回的数据进行额外异步处理的函数
 * @param {number} [config.expirySeconds] - （可选）缓存有效期（秒），若不提供，则使用cacheHelper中的默认值
 * @param {boolean} [config.forceRefresh=false] - （可选）是否强制刷新，忽略缓存
 * @returns {Promise<any>} 返回获取或处理后的数据
 */
async function fetchDataWithCache({
    cacheKey,
    fetchFn,
    fetchParams = [],
    processFn,
    expirySeconds,
    forceRefresh = false,
    // 新增：包含原始云链接字段名的数组，用于缓存刷新检查，例如 ['audioUrlDB', 'imageUrlDB']
    cloudLinkDbFields = []
}) {
    if (!forceRefresh) {
        const cachedItem = cacheHelper.getCache(cacheKey); // cacheHelper 返回的是 {data, expiry}

        if (cachedItem !== null) {
            let cachedData = cachedItem; // 直接取用缓存的数据部分
            let needsReSave = false;

            // 检查 cachedData 是否是数组，取第一个元素判断过期；否则直接判断 cachedData 对象
            const itemToCheckForExpiry = Array.isArray(cachedData) ? (cachedData.length > 0 ? cachedData[0] : null) : cachedData;

            if (itemToCheckForExpiry && itemToCheckForExpiry.expiresAt && itemToCheckForExpiry.expiresAt <= Date.now()) {
                console.log(`[DataHelper] Cache for ${cacheKey} links expired or near expiry. Refreshing temp links.`);

                const itemsToRefresh = Array.isArray(cachedData) ? cachedData : [cachedData];
                const refreshSuccess = await batchRefreshTempLinksInItems(itemsToRefresh, cloudLinkDbFields);

                if (refreshSuccess) { // 如果刷新尝试过（无论具体链接是否成功获取，时间戳都会更新）
                    // batchRefreshTempLinksInItems 原地修改了 itemsToRefresh (即 cachedData 或其元素)
                    // 并更新了 expiresAt
                    needsReSave = true;
                }
            }

            if (needsReSave) {
                // 更新缓存中的数据和它自身的总过期时间（如果需要，或者只更新数据）
                // 注意: cacheHelper.setCache 期望的是数据本身，它内部会包装 expiry
                console.log(`[DataHelper] Re-saving updated cache for ${cacheKey} after link refresh.`);
                cacheHelper.setCache(cacheKey, cachedData, expirySeconds); // 使用原有的缓存总有效期
            }
            return cachedData;
        }
    }

    console.log(`[DataHelper] Cache miss or force refresh for: ${cacheKey}. Fetching from source.`);
    try {
        let rawCloudData = await fetchFn(...fetchParams);
        let processedData = rawCloudData;
        if (processFn) {
            processedData = await processFn(rawCloudData);
        }

        if (processedData !== undefined && processedData !== null) {
            // 如果 processedData 是数组且 cloudLinkDbFields 有内容，确保每个元素都有 expiresAt
            if (Array.isArray(processedData) && cloudLinkDbFields.length > 0) {
                const newExpiresAt = Date.now() + TEMP_LINK_VALID_DURATION;
                processedData.forEach(item => {
                    if (typeof item === 'object' && item !== null) {
                        item.expiresAt = newExpiresAt; // 确保新获取的数据也有此标记
                    }
                });
            } else if (typeof processedData === 'object' && processedData !== null && cloudLinkDbFields.length > 0) {
                 // 如果是单个对象
                processedData.expiresAt = Date.now() + TEMP_LINK_VALID_DURATION;
            }
            cacheHelper.setCache(cacheKey, processedData, expirySeconds);
        }
        return processedData;
    } catch (error) {
        console.error(`[DataHelper] Error fetching/processing data for ${cacheKey}:`, error.message || error);
        throw error;
    }
}

// --- 具体数据接口 ---

/**
 * 获取用户信息
 * @param {boolean} [forceRefresh=false] - 是否强制刷新
 * @returns {Promise<Object|null>} 用户信息对象或null
 */
async function getUserInfo(forceRefresh = false) {

    console.error("getUserInfo in...")

    try {
        const userInfo = await fetchDataWithCache({
            cacheKey: cacheHelper.CACHE_KEYS.USER_INFO,
            fetchFn: cloudHelper.userApi.initUserLearningInfo,
            processFn: (data) => {
                const app = getApp(); // 在函数内部获取 app 实例
                if (app && app.globalData && data && data.open_id) {
                    app.globalData.userInfo = data;
                    app.globalData.isLoggedIn = true;
                    return data;
                }
                console.warn('[DataHelper] getUserInfo: processFn received invalid data or app instance unavailable', data, app);
                return null;
            },
            forceRefresh: forceRefresh
        });
        return userInfo;
    } catch (error) {
        console.error('[DataHelper] getUserInfo failed:', error);
        const app = getApp(); // 在函数内部获取 app 实例
        if (app && app.globalData) {
            app.globalData.userInfo = null;
            app.globalData.isLoggedIn = false;
        } else {
            console.error('[DataHelper] getUserInfo catch: App instance or globalData not available to reset state.');
        }
        return null;
    }
}

/**
 * 获取学习总计划
 * @param {boolean} [forceRefresh=false] - 是否强制刷新
 * @returns {Promise<Object|null>} 学习计划对象或null
 */
async function getLearningPlan(forceRefresh = false) {
    try {
        return await fetchDataWithCache({
            cacheKey: cacheHelper.CACHE_KEYS.LEARNING_PLAN,
            fetchFn: cloudHelper.planApi.getAllPlans,
            processFn: (result) => {
                if (result) {
                    let planData = result;
                    if (Array.isArray(planData) && planData.length > 0) {
                        return planData[0];
                    } else if (typeof planData === 'object' && !Array.isArray(planData) && planData !== null) {
                        return planData;
                    }
                    return null;
                }
                return null;
            },
            forceRefresh: forceRefresh
        });
    } catch (error) {
        console.error('[DataHelper] getLearningPlan failed:', error);
        return null;
    }
}

/**
 * 获取每日任务
 * @param {string} planId - 计划ID
 * @param {number} day - 天数
 * @param {boolean} [forceRefresh=false] - 是否强制刷新
 * @returns {Promise<Object|null>} 包含tasks和planItemId的对象或null
 */
async function getDailyTasks(planId, day, forceRefresh = false) {
    if (!planId || typeof day !== 'number') {
        console.error('[DataHelper] getDailyTasks: planId and day are required.');
        return Promise.reject(new Error('planId 和 day 是必须的'));
    }
    try {
        return await fetchDataWithCache({
            cacheKey: `${cacheHelper.CACHE_KEYS.DAILY_TASK_PREFIX}${planId}_${day}`,
            fetchFn: cloudHelper.planApi.getDailyTask,
            fetchParams: [planId, day],
            processFn: (cloudResponse) => {
                if (cloudResponse && cloudResponse.data) {
                    const actualData = cloudResponse.data;

                    if (actualData.tasks) {
                        const planItemId = actualData._id;
                        const formattedTasks = (actualData.tasks || [])
                            .filter(task => task.type !== 'dialogue')
                            .map((task, index) => {
                                const taskConfig = {
                                    phonics: { color: '#4080FF', typeText: '拼读规则' },
                                    words: { color: '#00C292', typeText: '单词学习' },
                                    story: { color: '#9C27B0', typeText: '故事阅读' },
                                    quiz: { color: '#FF9800', typeText: '小测验' }
                                };
                                const config = taskConfig[task.type] || taskConfig.phonics;
                                return {
                                    id: task.task_id || String(index + 1),
                                    title: task.title || '未命名任务',
                                    subtitle: task.sub_title || '',
                                    type: config.typeText,
                                    color: config.color,
                                    content_ids: task.content_ids || [],
                                    task_type: task.type,
                                    duration: task.duration || 0,
                                    points: task.points || 0,
                                    is_completed: task.is_completed || false,
                                };
                            });
                        return { tasks: formattedTasks, planItemId: planItemId, originalData: actualData };
                    } else {
                        return { tasks: [], planItemId: actualData._id || null, originalData: actualData };
                    }
                }
                console.warn('[DataHelper] getDailyTasks processFn: Received invalid or empty cloudResponse or cloudResponse.data for plan ' + planId + ', day ' + day, cloudResponse);
                return null;
            },
            forceRefresh: forceRefresh
        });
    } catch (error) {
        console.error(`[DataHelper] getDailyTasks for plan ${planId}, day ${day} failed:`, error);
        return null;
    }
}

/**
 * 获取拼读规则内容
 * @param {string[]} ids - 拼读规则ID数组
 * @param {boolean} [forceRefresh=false] - 是否强制刷新
 * @returns {Promise<Array>} 拼读规则对象数组
 */
async function getPhonicsContent(ids, forceRefresh = false) {
    if (!ids || !Array.isArray(ids) || ids.length === 0) {
        return [];
    }
    try {
        return await fetchDataWithCache({
            cacheKey: `${cacheHelper.CACHE_KEYS.PHONICS_CONTENT_PREFIX}${ids.join('_')}`,
            fetchFn: cloudHelper.contentApi.getPhonics,
            fetchParams: [{ ids }],
            cloudLinkDbFields: ['audioUrlDB'], // 声明此数据类型包含的原始云链接字段
            processFn: async (cloudResponse) => {
                if (cloudResponse && cloudResponse.data && cloudResponse.data.list) {
                    const newExpiresAt = Date.now() + TEMP_LINK_VALID_DURATION;
                    return Promise.all(cloudResponse.data.list.map(async rule => ({
                        id: rule._id,
                        title: `${rule.letter || ''} ${rule.phonetic || ''}`,
                        description: rule.pronunciation_rule || '',
                        letter: rule.letter || '',
                        phonetic: rule.phonetic || '',
                        audioUrlDB: rule.audio_url || '', // 保存原始云路径
                        audioUrl: await resolveCloudFileURL(rule.audio_url || ''), // 首次解析
                        examples: rule.examples || [],
                        type: rule.type || '',
                        subtype: rule.subtype || '',
                        highlight_graphemes: rule.highlight_graphemes || [],
                        examples_detailed: rule.examples_detailed || [],
                        completed: false,
                        expiresAt: newExpiresAt // 设置统一的过期时间戳
                    })));
                }
                return [];
            },
            expirySeconds: 7 * 24 * 60 * 60,
            forceRefresh: forceRefresh
        });
    } catch (error) {
        console.error(`[DataHelper] getPhonicsContent for IDs ${ids.join(',')} failed:`, error);
        return [];
    }
}

/**
 * 根据拼读规则ID获取关联的单词列表
 * @param {string[]} phonicsRuleIds - 拼读规则ID数组
 * @param {Object} [options={}] - 其他查询选项，如 limit, skip
 * @param {boolean} [forceRefresh=false] - 是否强制刷新
 * @returns {Promise<Array>} 单词对象数组
 */
async function getWordsByPhonicsRuleIds(phonicsRuleIds, options = {}, forceRefresh = false) {
    if (!phonicsRuleIds || !Array.isArray(phonicsRuleIds) || phonicsRuleIds.length === 0) {
        return [];
    }

    // +++ 对 IDs 进行排序，确保缓存键的一致性 +++
    const sortedIds = [...phonicsRuleIds].sort();

    // 构建缓存键时使用排序后的 IDs
    // 同时，将 options 对象（如果存在且有内容）序列化后加入缓存键，确保不同的 options (如 limit) 对应不同的缓存
    let optionsCacheSegment = '';
    if (options && Object.keys(options).length > 0) {
        try {
            optionsCacheSegment = `_${JSON.stringify(options)}`;
        } catch (e) {
            console.warn('[DataHelper] Failed to stringify options for cache key:', options);
        }
    }
    // 使用排序后的 sortedIds 生成 cacheKey
    const cacheKey = `${cacheHelper.CACHE_KEYS.WORDS_BY_PHONICS_RULE_IDS_PREFIX}${sortedIds.join('_')}${optionsCacheSegment}`;

    try {
        return await fetchDataWithCache({
            cacheKey: cacheKey,
            fetchFn: cloudHelper.contentApi.getWords,
            // fetchParams 也应使用排序后的 sortedIds
            fetchParams: [{ phonics_rule_ids: sortedIds, ...options }],
            cloudLinkDbFields: ['audioUrlDB', 'exampleAudioUrlDB', 'imageUrlDB'], // 声明此数据类型包含的原始云链接字段
            processFn: async (cloudResponse) => {
                if (cloudResponse && cloudResponse.data && cloudResponse.data.list) {
                    const newExpiresAt = Date.now() + TEMP_LINK_VALID_DURATION;
                    return Promise.all(cloudResponse.data.list.map(async word => {
                        let audioUrl = word.audio_url;
                        let exampleAudioUrl = word.example_audio_url;
                        let imageUrl = word.image_url;

                        if (audioUrl && audioUrl.startsWith('cloud://')) {
                            audioUrl = await resolveCloudFileURL(audioUrl);
                        }
                        if (exampleAudioUrl && exampleAudioUrl.startsWith('cloud://')) {
                            exampleAudioUrl = await resolveCloudFileURL(exampleAudioUrl);
                        }
                        if (imageUrl && imageUrl.startsWith('cloud://')) {
                            imageUrl = await resolveCloudFileURL(imageUrl);
                        }

                        return {
                            id: word._id,
                            word: word.word,
                            meaning: word.meaning,
                            phonetic: word.phonetic,
                            exampleSentence: word.example_sentence,
                            exampleAudioUrlDB: word.example_audio_url || '',
                            exampleAudioUrl: exampleAudioUrl,
                            audioUrlDB: word.audio_url || '',
                            audioUrl: audioUrl,
                            imageUrlDB: word.image_url || '',
                            imageUrl: imageUrl,
                            phonics_rule_id: word.phonics_rule_id,
                            tags: word.tags || [],
                            difficulty: word.difficulty,
                            known: word.known || false,
                            // 确保 phonics_highlight_parts 存在且是数组，否则默认为空数组
                            phonics_highlight_parts: Array.isArray(word.phonics_highlight_parts) ? word.phonics_highlight_parts : [],
                            expiresAt: newExpiresAt // 设置统一的过期时间戳
                        };
                    }));
                }
                console.warn('[DataHelper] getWordsByPhonicsRuleIds: cloudResponse.data.list is undefined or not an array', cloudResponse);
                return [];
            },
            expirySeconds: cacheHelper.DEFAULT_EXPIRY_SECONDS, // 使用默认缓存时间
            forceRefresh: forceRefresh
        });
    } catch (error) {
        console.error(`[DataHelper] getWordsByPhonicsRuleIds for rules ${phonicsRuleIds.join(',')} failed:`, error);
        return [];
    }
}


/**
 * 获取故事内容
 * @param {string[]} ids - 故事ID数组
 * @param {boolean} [forceRefresh=false] - 是否强制刷新
 * @returns {Promise<Array>} 故事对象数组
 */
async function getStoriesContent(ids, forceRefresh = false) {
    if (!ids || !Array.isArray(ids) || ids.length === 0) {
        return [];
    }
    const cacheKey = `${cacheHelper.CACHE_KEYS.STORIES_CONTENT_PREFIX}${ids.join('_')}`;
    try {
        return await fetchDataWithCache({
            cacheKey: cacheKey,
            fetchFn: cloudHelper.contentApi.getStories,
            fetchParams: [{ ids }],
            cloudLinkDbFields: ['coverImageUrlDB', 'audioUrlDB'], // 声明
            processFn: async (cloudResponse) => {
                if (cloudResponse && cloudResponse.data && cloudResponse.data.list) {
                    const newExpiresAt = Date.now() + TEMP_LINK_VALID_DURATION;
                    return Promise.all(cloudResponse.data.list.map(async story => {
                        const storyContent = story.content || '';
                        const segmentsRaw = storyContent.match(/[^.?!]+[.?!]+/g);
                        const finalSegments = segmentsRaw ? segmentsRaw.map(s => s.trim()).filter(s => s.length > 0) : [];
                        let segments = finalSegments;
                        if (segments.length === 0 && storyContent.trim().length > 0) {
                            segments = [storyContent.trim()];
                        }

                        return {
                            id: story._id,
                            title: story.title || '',
                            content: storyContent,
                            chinese_content: story.chinese_content || '',
                            coverImageUrlDB: story.cover_image || '',
                            coverImageUrl: await resolveCloudFileURL(story.cover_image || ''),
                            audioUrlDB: story.audio_url || '',
                            audioUrl: await resolveCloudFileURL(story.audio_url || ''),
                            completed: false,
                            segments: segments,
                            expiresAt: newExpiresAt // 设置统一的过期时间戳
                        };
                    }));
                }
                return [];
            },
            expirySeconds: 7 * 24 * 60 * 60,
            forceRefresh: forceRefresh
        });
    } catch (error) {
        console.error(`[DataHelper] getStoriesContent for IDs ${ids.join(',')} failed:`, error);
        return [];
    }
}

/**
 * 获取所有用于练习模块的计划项列表
 * @param {boolean} [forceRefresh=false] - 是否强制刷新
 * @returns {Promise<Array>} 练习计划项数组
 */
async function getAllPracticeItems(forceRefresh = false) {
    try {
        return await fetchDataWithCache({
            cacheKey: cacheHelper.CACHE_KEYS.PRACTICE_ALL_DAY_PLAN_ITEMS,
            fetchFn: cloudHelper.practiceApi.getPracticeItems,
            fetchParams: [{}],
            processFn: (cloudResponse) => {
                if (cloudResponse && cloudResponse.data && Array.isArray(cloudResponse.data)) {
                    return cloudResponse.data.map(item => ({
                        day: item.day,
                        plan_item_id: item._id || item.plan_item_id,
                        title: item.title || `第 ${item.day} 天练习`,
                        tasks: Array.isArray(item.tasks) ? item.tasks.map(task => ({
                            task_id: task.task_id || task._id,
                            type: task.type,
                            title: task.title,
                            sub_title: task.sub_title,
                            content_ids: task.content_ids || [],
                        })) : [],
                        ...item
                    })).sort((a, b) => a.day - b.day);
                } else if (Array.isArray(cloudResponse)) {
                    return cloudResponse.map(item => ({
                        day: item.day,
                        plan_item_id: item._id || item.plan_item_id,
                        title: item.title || `第 ${item.day} 天练习`,
                        tasks: Array.isArray(item.tasks) ? item.tasks.map(task => ({
                            task_id: task.task_id || task._id,
                            type: task.type,
                            title: task.title,
                            sub_title: task.sub_title,
                            content_ids: task.content_ids || [],
                        })) : [],
                        ...item
                    })).sort((a, b) => a.day - b.day);
                }
                console.warn('[DataHelper] getAllPracticeItems: Unexpected cloudResponse structure or empty data', cloudResponse);
                return [];
            },
            forceRefresh: forceRefresh
        });
    } catch (error) {
        console.error('[DataHelper] getAllPracticeItems failed:', error);
        return [];
    }
}

/**
 * 获取测验内容
 * @param {string[]} ids - 测验ID数组
 * @param {boolean} [forceRefresh=false] - 是否强制刷新
 * @returns {Promise<Array>} 测验对象数组
 */
async function getQuizzesContent(ids, forceRefresh = false) {
    if (!ids || !Array.isArray(ids) || ids.length === 0) {
        return [];
    }
    // +++ 对 phonics_rule_ids (即参数ids) 进行排序，确保缓存键的一致性 +++
    const sortedIds = [...ids].sort();
    // 使用排序后的 sortedIds 生成 cacheKey
    const cacheKey = `${cacheHelper.CACHE_KEYS.QUIZZES_CONTENT_PREFIX}${sortedIds.join('_')}`;
    try {
        return await fetchDataWithCache({
            cacheKey: cacheKey,
            fetchFn: cloudHelper.contentApi.getQuizzes,
            fetchParams: [{ phonics_rule_ids: sortedIds }],
            cloudLinkDbFields: [], // 题目内部目前没有需要批量解析的云链接，保持为空或按需添加
            processFn: async (cloudResponse) => {
                // 根据云函数 duo_abc_content_get_quizzes 的结构，
                // cloudResponse.data 是单个测验对象，
                // cloudResponse.data.list 是该测验的题目列表。
                if (cloudResponse && cloudResponse.data) {
                    const quizDataFromServer = cloudResponse.data; // quizDataFromServer 即为单个测验对象
                    const newExpiresAt = Date.now() + TEMP_LINK_VALID_DURATION;

                    // 直接处理题目列表 (quizDataFromServer.list)
                    // 当前假设题目内没有需要异步解析的云链接 (如每道题的图片/音频)
                    // 如果有，则需要像其他 processFn 那样对 questions 进行 map 和 await Promise.all
                    const processedQuestions = quizDataFromServer.list && Array.isArray(quizDataFromServer.list) ?
                        quizDataFromServer.list.map(q => ({
                            ...q,
                            // 这里可以添加针对单个问题的处理逻辑，如果问题对象内有云链接，则需要 resolveCloudFileURL
                            // 例如: imageUrl: await resolveCloudFileURL(q.imageUrlDB)
                            // 但根据 duo_abc_content_get_quizzes 的代码，原子题目结构目前不包含直接的云文件URL字段
                        })) : [];

                    const singleQuizObject = {
                        id: quizDataFromServer._id, // 测验实例的ID
                        title: quizDataFromServer.title, // 测验实例的标题
                        questions: processedQuestions, // 处理后的题目列表
                        total: quizDataFromServer.total, // 题目总数
                        related_phonics_ids: quizDataFromServer.related_phonics_ids, // 相关的拼读规则ID
                        expiresAt: newExpiresAt // 为整个测验对象设置过期时间戳
                    };

                    return [singleQuizObject]; // 返回包含单个测验对象的数组
                }
                console.warn('[DataHelper] getQuizzesContent: cloudResponse 或 cloudResponse.data 结构不符合预期。', cloudResponse);
                return []; // 不符合预期则返回空数组
            },
            expirySeconds: 24 * 60 * 60,
            forceRefresh: forceRefresh
        });
    } catch (error) {
        console.error(`[DataHelper] getQuizzesContent for phonics_rule_ids ${sortedIds.join(',')} failed:`, error);
        return [];
    }
}

// +++ 新增获取测验历史列表的方法 +++
/**
 * 获取测验历史记录列表
 * @param {Object} options - 查询选项，例如 { contentType: 'quiz', limit: 10, skip: 0 }
 * @param {boolean} [forceRefresh=false] - 是否强制刷新
 * @returns {Promise<Array>} 历史测验列表
 */
async function getQuizHistory(options = {}, forceRefresh = false) {
    // 确保 options 是一个对象
    const queryOptions = (typeof options === 'object' && options !== null) ? options : {};
    // 为了缓存键的稳定性，对 options 的键进行排序后序列化
    const sortedOptionKeys = Object.keys(queryOptions).sort();
    const stableOptionsString = JSON.stringify(sortedOptionKeys.reduce((obj, key) => {
        obj[key] = queryOptions[key];
        return obj;
    }, {}));

    const cacheKey = `quiz_history_list_${stableOptionsString}`; // 使用稳定字符串生成缓存键
    try {
        return await fetchDataWithCache({
            cacheKey: cacheKey,
            fetchFn: cloudHelper.recordApi.getHistory,
            fetchParams: [queryOptions], // 将实际的 options 对象传递给云函数
            processFn: (cloudResponse) => { // 假设历史列表数据结构不需要特殊处理或链接解析
                if (cloudResponse && cloudResponse.data && Array.isArray(cloudResponse.data.list)) {
                    return cloudResponse.data.list;
                } else if (cloudResponse && Array.isArray(cloudResponse.data)) { // 兼容直接返回数组的情况
                    return cloudResponse.data;
                } else if (cloudResponse && Array.isArray(cloudResponse)) { // 兼容云函数直接返回数组列表的情况
                    return cloudResponse;
                }
                console.warn('[DataHelper] getQuizHistory: Unexpected cloudResponse structure or empty data', cloudResponse);
                return [];
            },
            expirySeconds: 1 * 60 * 60, // 历史列表缓存1小时
            forceRefresh: forceRefresh
        });
    } catch (error) {
        console.error(`[DataHelper] getQuizHistory with options ${stableOptionsString} failed:`, error);
        return [];
    }
}

// +++ 新增获取单个测验历史记录详情的方法 +++
/**
 * 获取单个测验历史记录详情
 * @param {string} recordId - 历史记录的ID
 * @param {boolean} [forceRefresh=false] - 是否强制刷新
 * @returns {Promise<Object|null>} 单个历史测验的详细记录，如果找不到则为null
 */
async function getQuizRecordDetail(recordId, forceRefresh = false) {
    if (!recordId || typeof recordId !== 'string') {
        console.error('[DataHelper] getQuizRecordDetail: recordId is required and must be a string.');
        return null;
    }
    const cacheKey = `quiz_record_detail_${recordId}`;
    try {
        return await fetchDataWithCache({
            cacheKey: cacheKey,
            fetchFn: cloudHelper.recordApi.getHistory,
            fetchParams: [{ recordId: recordId, contentType: 'quiz' }], // 指定 recordId 和 contentType
            processFn: (cloudResponse) => { // 假设记录详情数据结构不需要特殊处理或链接解析
                if (cloudResponse && cloudResponse.data) { // cloudHelper.recordApi.getHistory 可能返回单个对象或包含list的结构
                    // 如果云函数针对单个 recordId 返回的是对象本身而非包含list的结构
                    if (cloudResponse.data.list && Array.isArray(cloudResponse.data.list)) {
                         return cloudResponse.data.list.length > 0 ? cloudResponse.data.list[0] : null;
                    }
                    return cloudResponse.data; // 直接返回 data 部分
                }
                console.warn(`[DataHelper] getQuizRecordDetail for recordId ${recordId}: Did not find data.`, cloudResponse);
                return null;
            },
            expirySeconds: 24 * 60 * 60, // 详情可以缓存久一些
            forceRefresh: forceRefresh
        });
    } catch (error) {
        console.error(`[DataHelper] getQuizRecordDetail for recordId ${recordId} failed:`, error);
        return null;
    }
}

// +++ 新增学习进度查询方法 +++
/**
 * 获取单个计划项的学习进度
 * @param {string} planItemId - 计划项ID，例如 'plan_day_001'
 * @param {boolean} [forceRefresh=false] - 是否强制刷新
 * @returns {Promise<Object|null>} 学习进度对象，包含各类型完成状态
 */
async function getLearningProgress(planItemId, forceRefresh = false) {
    if (!planItemId || typeof planItemId !== 'string') {
        console.error('[DataHelper] getLearningProgress: planItemId is required and must be a string.');
        return null;
    }
    
    try {
        return await fetchDataWithCache({
            cacheKey: `${cacheHelper.CACHE_KEYS.LEARNING_PROGRESS_SINGLE_PREFIX}${planItemId}`,
            fetchFn: cloudHelper.recordApi.getProgress,
            fetchParams: [planItemId],
            processFn: (cloudResponse) => {
                // 云函数返回格式: { errCode: 0, errMsg: 'success', progress: {...} }
                if (cloudResponse && cloudResponse.errCode === 0 && cloudResponse.progress) {
                    return cloudResponse.progress;
                } else if (cloudResponse && cloudResponse.data && cloudResponse.data.progress) {
                    // 兼容可能的其他返回格式
                    return cloudResponse.data.progress;
                }
                console.warn(`[DataHelper] getLearningProgress for planItemId ${planItemId}: 云函数返回格式不符合预期`, cloudResponse);
                return null;
            },
            expirySeconds: 5 * 60, // 进度信息缓存5分钟，因为可能会频繁更新
            forceRefresh: forceRefresh
        });
    } catch (error) {
        console.error(`[DataHelper] getLearningProgress for planItemId ${planItemId} failed:`, error);
        return null;
    }
}

/**
 * 获取整个计划所有天数的学习进度
 * @param {string} planId - 计划ID
 * @param {number} [totalDays=28] - 总天数，默认28天
 * @param {boolean} [forceRefresh=false] - 是否强制刷新
 * @returns {Promise<Array>} 学习进度数组，每个元素包含一天的进度信息
 */
async function getLearningProgressAllDays(planId, totalDays = 28, forceRefresh = false) {
    if (!planId || typeof planId !== 'string') {
        console.error('[DataHelper] getLearningProgressAllDays: planId is required and must be a string.');
        return [];
    }
    
    try {
        return await fetchDataWithCache({
            cacheKey: `${cacheHelper.CACHE_KEYS.LEARNING_PROGRESS_ALL_DAYS_PREFIX}${planId}_${totalDays}`,
            fetchFn: cloudHelper.recordApi.getProgressAllDays,
            fetchParams: [planId, totalDays],
            processFn: (cloudResponse) => {
                // 云函数返回格式: { errCode: 0, errMsg: '成功获取所有天数进度', progressList: [...] }
                if (cloudResponse && cloudResponse.errCode === 0 && Array.isArray(cloudResponse.progressList)) {
                    return cloudResponse.progressList;
                } else if (cloudResponse && cloudResponse.data && Array.isArray(cloudResponse.data.progressList)) {
                    // 兼容可能的其他返回格式
                    return cloudResponse.data.progressList;
                } else if (cloudResponse && Array.isArray(cloudResponse.data)) {
                    // 兼容直接返回数组的情况
                    return cloudResponse.data;
                }
                console.warn(`[DataHelper] getLearningProgressAllDays for planId ${planId}: 云函数返回格式不符合预期`, cloudResponse);
                return [];
            },
            expirySeconds: 10 * 60, // 所有天数进度缓存10分钟
            forceRefresh: forceRefresh
        });
    } catch (error) {
        console.error(`[DataHelper] getLearningProgressAllDays for planId ${planId} failed:`, error);
        return [];
    }
}

module.exports = {
    // resolveCloudFileURL, // 单个解析函数可以不暴露，或者保留作为内部工具
    getUserInfo,
    getLearningPlan,
    getDailyTasks,
    getPhonicsContent,
    getWordsByPhonicsRuleIds,
    getStoriesContent,
    getAllPracticeItems,
    getQuizzesContent,
    // +++ 导出新增的方法 +++
    getQuizHistory,
    getQuizRecordDetail,
    getLearningProgress,
    getLearningProgressAllDays,
    clearCacheByKey: (key) => { // 简化版，直接暴露 cacheHelper.removeCache 的功能
      if (typeof key === 'string' && key.length > 0) {
        cacheHelper.removeCache(key); // cacheHelper.removeCache 期望的是不带前缀的 key
        console.log(`[DataHelper] Cleared cache for key (without prefix): ${key}`);
      } else {
        console.warn(`[DataHelper] clearCacheByKey: Invalid key provided: ${key}`);
      }
    },
    // 如果需要更复杂的特定缓存清理逻辑，可以再实现 clearSpecificCache
};
