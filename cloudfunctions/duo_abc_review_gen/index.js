// 云函数入口文件
const cloud = require('wx-server-sdk')

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV }) // 使用当前云环境

const db = cloud.database()
const _ = db.command

// --- 子类型映射 ---
const SUBTYPE_MAP = {
  'consonants_basic': '基础辅音',
  'consonants_combinations': '辅音组合',
  'consonants_clusters': '辅音丛', // 假设的键名，请根据实际数据调整
  'vowels_short': '短元音',
  'vowels_long': '长元音',
  'vowels_combinations': '元音组合', // 假设的键名
  'special_syllables': '开/闭音节', // 简化名称
  'special_magic_e': '魔法e规则',
  'special_vowel_pairs': '元音对规则', // 简化名称
  'special_r_controlled': 'r控元音规则'
  // ... 根据你的 duo_abc_phonics_rules 表中的实际 type 和 subtype 值补充或调整
};

// --- 辅助函数：获取拼读规则的详细信息 ---
async function getPhonicsRuleDetails(ruleIds) {
  if (!ruleIds || ruleIds.length === 0) {
    return {};
  }
  // 使用 IN 查询批量获取规则信息
  const query = db.collection('duo_abc_phonics_rules')
    .where({
      _id: _.in(ruleIds)
    })
    .field({ // 获取需要的字段
      _id: true,
      type: true,
      subtype: true,
      letter: true // 需要 letter 来生成标题
    })
    .limit(ruleIds.length) // 限制数量
    .get();

  try {
    const res = await query;
    const detailsMap = {};
    if (res.data) {
      res.data.forEach(rule => {
        detailsMap[rule._id] = rule; // 以 ruleId 为键存储详细信息
      });
    }
    return detailsMap;
  } catch (err) {
    console.error(`批量获取规则详情失败: ${ruleIds.join(',')}`, err);
    return {}; // 返回空对象表示失败
  }
}

// --- 移除 determineGroupTaskType 函数 ---
// async function determineGroupTaskType(ruleIds) { ... }


// 云函数入口函数
exports.main = async (event, context) => {
  const wxContext = cloud.getWXContext();
  // --- 修改点：统一使用 OPENID ---
  const openid = wxContext.FROM_OPENID || wxContext.OPENID

  if (!openid) {
      return { code: 2, message: "无法获取用户信息 OPENID", data: [] };
  }


  const MAX_TOTAL_REVIEW_ITEMS = event.maxItems || 10; // 稍微增加云函数返回上限，前端控制最终显示数量

  try {
    // 1. 获取用户进度和计划ID
    // --- 修改点：使用 openid 查询 ---
    const userProfile = await db.collection('duo_abc_user_profiles')
      .where({ open_id: openid }) // 使用 open_id 字段查询
      .field({ progress: true, learning_plan_id: true })
      .get();

    if (!userProfile.data || userProfile.data.length === 0 || !userProfile.data[0].progress) {
      return { code: 1, message: "未找到用户或用户进度信息", data: [] };
    }
    const currentDay = userProfile.data[0].progress.current_day || 1;
    const learningPlanId = userProfile.data[0].learning_plan_id;
    if (!learningPlanId) {
        return { code: 1, message: "用户未关联学习计划", data: [] };
    }
    console.log(`用户 ${openid}, 当前学习天数: ${currentDay}, 计划ID: ${learningPlanId}`);


    // 2. 获取已学习的计划项 (代码同前)
    const planItemsRes = await db.collection('duo_abc_learning_plan_items')
      .where({
        plan_id: learningPlanId,
        day: _.lte(currentDay)
      })
      .field({ day: true, tasks: true })
      .orderBy('day', 'asc')
      .get();

    if (!planItemsRes.data || planItemsRes.data.length === 0) {
      return { code: 0, message: "暂无已学习内容可供复习", data: [] };
    }

    // 3. 提取当天和过往的 Phonics 规则 ID (代码同前)
    const todayRuleIds = new Set();
    const pastRuleInfoMap = new Map();
    planItemsRes.data.forEach(item => {
      const day = item.day;
      if (item.tasks && Array.isArray(item.tasks)) {
        item.tasks.forEach(task => {
          if (task.type === 'phonics' && task.content_ids && Array.isArray(task.content_ids)) {
            task.content_ids.forEach(ruleId => {
              if (day === currentDay) {
                todayRuleIds.add(ruleId);
              } else {
                // 只记录第一次学习的日期
                if (!pastRuleInfoMap.has(ruleId)) {
                    pastRuleInfoMap.set(ruleId, { day: day });
                }
              }
            });
          }
        });
      }
    });

    // --- *** 核心修改点：重新组织任务生成逻辑 *** ---
    const reviewTasks = [];

    // 3.1 创建 "今日复习" 任务 (如果今天有学习内容)
    if (todayRuleIds.size > 0) {
      const todayRuleIdsArray = Array.from(todayRuleIds);
      reviewTasks.push({
        id: `today_review_${Date.now()}`, // 生成一个唯一ID
        title: "今日待复习", // 统一标题
        phonics_rule_ids: todayRuleIdsArray,
        status: 'pending',
        isToday: true, // 标记为今天
        // daysAgo: 0, // 可以选择在这里加，或者让前端处理
        createdAt: db.serverDate() // 可选，用于可能的排序或计算
      });
    }

    // 3.2 处理过往复习任务
    const pastRulesToReview = [];
    if (pastRuleInfoMap.size > 0) {
        // 过滤掉今天也学习了的规则
        const filteredPastRules = Array.from(pastRuleInfoMap.entries())
            .filter(([ruleId, info]) => !todayRuleIds.has(ruleId))
            .map(([ruleId, info]) => ({
                ruleId,
                dayLearned: info.day,
                daysAgo: currentDay - info.day // 计算距离天数
            }));

        // 按天数倒序排列，最久远的优先
        filteredPastRules.sort((a, b) => b.daysAgo - a.daysAgo);

        // 确定需要选择多少个过往任务
        const numPastToSelect = Math.max(0, MAX_TOTAL_REVIEW_ITEMS - reviewTasks.length); // 减去已有的今日任务
        const selectedPastRules = filteredPastRules.slice(0, numPastToSelect);

        if (selectedPastRules.length > 0) {
            const pastRuleIdsToFetch = selectedPastRules.map(r => r.ruleId);
            const pastRuleDetailsMap = await getPhonicsRuleDetails(pastRuleIdsToFetch);

            // 按 type/subtype 分组过往任务 (保持原有逻辑)
            const pastRuleGroups = {};
            selectedPastRules.forEach(({ ruleId, daysAgo }) => {
                const details = pastRuleDetailsMap[ruleId];
                 if (details && details.type && details.subtype) {
                    const groupKey = `${details.type}_${details.subtype}`;
                    if (!pastRuleGroups[groupKey]) {
                        pastRuleGroups[groupKey] = { ruleIds: [], letters: new Set(), maxDaysAgo: 0 };
                    }
                    pastRuleGroups[groupKey].ruleIds.push(ruleId);
                    if (details.letter) {
                        pastRuleGroups[groupKey].letters.add(details.letter);
                    }
                    // 记录这个组里最久远的天数
                    pastRuleGroups[groupKey].maxDaysAgo = Math.max(pastRuleGroups[groupKey].maxDaysAgo, daysAgo);
                } else {
                    console.warn(`过往规则 ${ruleId} 缺少 type 或 subtype 信息，无法分组`);
                }
            });

            // 为每个过往分组生成任务
            Object.entries(pastRuleGroups).forEach(([groupKey, groupData]) => {
                const subtypeName = SUBTYPE_MAP[groupKey] || groupKey;
                const lettersString = Array.from(groupData.letters).sort().join(', ');
                const finalTitle = `${subtypeName}${lettersString ? ': ' + lettersString : ''}`;
                reviewTasks.push({
                    id: `past_group_${groupKey}_${Date.now()}`,
                    title: finalTitle,
                    phonics_rule_ids: groupData.ruleIds,
                    status: 'pending',
                    isToday: false, // 标记为过往
                    daysAgo: groupData.maxDaysAgo, // 使用组内最大的天数
                    createdAt: db.serverDate()
                });
            });
        }
    }

    // 8. (可选) 按优先级排序: 今天优先，然后按天数倒序
    reviewTasks.sort((a, b) => {
        if (a.isToday !== b.isToday) {
            return (b.isToday ? 1 : 0) - (a.isToday ? 1 : 0); // 今天优先
        }
        // 如果都不是今天，按 daysAgo 降序 (天数大的在前)
        return (b.daysAgo || 0) - (a.daysAgo || 0);
    });

    // 9. 限制最终返回的任务数量 (如果需要前端处理，这里可以不限制或限制宽松些)
    // reviewTasks = reviewTasks.slice(0, MAX_TOTAL_REVIEW_ITEMS);

    console.log(`最终生成的复习任务总数: ${reviewTasks.length}`, reviewTasks);

    return {
      code: 0,
      message: "获取复习任务成功",
      data: reviewTasks
    };

  } catch (error) {
    console.error('生成复习任务失败:', error);
    return {
      code: 500,
      message: `服务器内部错误: ${error.message || '获取复习任务失败'}`,
      error: error
    };
  }
}