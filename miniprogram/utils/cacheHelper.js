const CACHE_PREFIX = 'duo_abc_cache_'; // 缓存前缀，避免与其他缓存冲突
const DEFAULT_EXPIRY_SECONDS = 24 * 60 * 60; // 默认缓存过期时间：24小时

/**
 * 设置缓存
 * @param {string} key 缓存键名 (不需要带前缀)
 * @param {any} data 要缓存的数据
 * @param {number} [expirySeconds=DEFAULT_EXPIRY_SECONDS] 过期时间（秒）。如果为0，则表示永不过期。
 */
function setCache(key, data, expirySeconds = DEFAULT_EXPIRY_SECONDS) {
  const fullKey = CACHE_PREFIX + key;
  const cacheItem = {
    data: data,
    // 计算过期时间戳，0 表示永不过期
    expiry: expirySeconds > 0 ? Date.now() + expirySeconds * 1000 : 0,
  };
  try {
    wx.setStorageSync(fullKey, cacheItem);
    // console.log(`[Cache] Set: ${fullKey}`, data); // 调试时可以打开
  } catch (e) {
    console.error(`[Cache] Set failed for ${fullKey}:`, e);
  }
}

/**
 * 获取缓存
 * @param {string} key 缓存键名 (不需要带前缀)
 * @returns {any | null} 返回缓存的数据，如果缓存不存在或已过期，则返回 null
 */
function getCache(key) {
  const fullKey = CACHE_PREFIX + key;
  try {
    const cacheItem = wx.getStorageSync(fullKey);
    if (cacheItem) {
      // 检查缓存是否过期，expiry 为 0 表示永不过期
      if (cacheItem.expiry === 0 || cacheItem.expiry > Date.now()) {
        // console.log(`[Cache] Hit: ${fullKey}`, cacheItem.data); // 调试时可以打开
        return cacheItem.data;
      } else {
        // console.log(`[Cache] Expired: ${fullKey}`); // 调试时可以打开
        wx.removeStorageSync(fullKey); // 缓存已过期，主动移除
        return null;
      }
    }
    // console.log(`[Cache] Miss: ${fullKey}`); // 调试时可以打开
    return null;
  } catch (e) {
    console.error(`[Cache] Get failed for ${fullKey}:`, e);
    return null;
  }
}

/**
 * 移除指定键名的缓存
 * @param {string} key 缓存键名 (不需要带前缀)
 */
function removeCache(key) {
  const fullKey = CACHE_PREFIX + key;
  try {
    wx.removeStorageSync(fullKey);
    // console.log(`[Cache] Removed: ${fullKey}`); // 调试时可以打开
  } catch (e) {
    console.error(`[Cache] Remove failed for ${fullKey}:`, e);
  }
}

/**
 * 清空所有由本工具类设置的缓存（即所有带特定前缀的缓存）
 */
function clearAllAppCache() {
  try {
    const res = wx.getStorageInfoSync();
    res.keys.forEach(key => {
      if (key.startsWith(CACHE_PREFIX)) {
        wx.removeStorageSync(key);
        // console.log(`[Cache] Cleared by clearAllAppCache: ${key}`); // 调试时可以打开
      }
    });
  } catch (e) {
    console.error('[Cache] Clear all app cache failed:', e);
  }
}

// 定义常用的缓存键常量，方便统一管理和引用
const CACHE_KEYS = {
  USER_INFO: 'user_info',             // 用户信息
  LEARNING_PLAN: 'learning_plan_data', // 学习计划主体数据
  DAILY_TASK_PREFIX: 'daily_task_',   // 每日任务缓存键前缀 (后接 planId_day)
  PRACTICE_ALL_DAY_PLAN_ITEMS: 'practice_all_day_plan_items', // 新增：用于练习模块存储所有可练习的计划项列表
  WORDS_BY_PHONICS_RULE_IDS_PREFIX: 'words_for_phonics_rules_', 
  PHONICS_CONTENT_PREFIX: 'phonics_content_', // 示例：如果拼读内容也需要统一前缀
  STORIES_CONTENT_PREFIX: 'stories_content_', // 示例：如果故事内容也需要统一前缀
  QUIZZES_CONTENT_PREFIX: 'quizzes_content_', // 示例：如果测验内容也需要统一前缀
  // 新增：学习进度相关缓存键
  LEARNING_PROGRESS_SINGLE_PREFIX: 'learning_progress_single_', // 单个计划项进度缓存键前缀 (后接 planItemId)
  LEARNING_PROGRESS_ALL_DAYS_PREFIX: 'learning_progress_all_days_', // 所有天数进度缓存键前缀 (后接 planId)
};

module.exports = {
  setCache,
  getCache,
  removeCache,
  clearAllAppCache,
  CACHE_KEYS,
};