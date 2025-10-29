// 云函数入口文件
const cloud = require('wx-server-sdk')

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV }) // 使用当前云环境
const db = cloud.database()
const _ = db.command

// 云函数入口函数
exports.main = async (event, context) => {
  const wxContext = cloud.getWXContext()
  const openid = wxContext.FROM_OPENID || wxContext.OPENID

  if (!openid) {
    return {
      errCode: -1,
      errMsg: '用户未登录',
      progressList: []
    }
  }

  const { planId, totalDays = 28 } = event // 接收 planId，默认为28天
  if (!planId) {
    return {
      errCode: -2,
      errMsg: 'planId 为必需参数',
      progressList: []
    }
  }

  try {
    console.log(`[云函数] 开始为用户 ${openid} 和计划 ${planId} 获取 ${totalDays} 天的进度`);

    // 1. 查询该 planId 下该用户的所有相关学习记录
    // 为了提高效率，我们只查询 planItemId 以 'plan_day_' 开头的记录
    const recordsRes = await db.collection('duo_abc_learning_records')
      .where({
        _openid: openid,
        planId: planId,
        planItemId: db.RegExp({ // 正则表达式匹配 plan_day_ seguida de dígitos
          regexp: `^plan_day_\\d+`, // 匹配 "plan_day_" 开头，后跟数字
          options: 'i', // 不区分大小写
        })
      })
      .field({ // 仅获取需要的字段以优化性能
        planItemId: true,
        contentType: true
      })
      .limit(1000) // 假设一个plan最多几百条记录，根据实际情况调整
      .get()

    const records = recordsRes.data
    console.log(`[云函数] 查询到 ${records.length} 条原始学习记录`);

    // 2. 初始化 `totalDays` 天的进度对象数组
    // 结构: { day: 1, planItemIdRaw: "plan_day_001", learnCompleted: false, ... }
    let progressMap = new Map(); // 使用 Map 方便通过 planItemId 查找和更新
    for (let i = 1; i <= totalDays; i++) {
      const dayNumberPadded = String(i).padStart(3, '0'); // 将数字格式化为三位数，如 001, 002, ..., 028
      const currentPlanItemId = `plan_day_${dayNumberPadded}`;
      progressMap.set(currentPlanItemId, {
        day: i, // 天数，用于组件显示
        _planItemIdInternal: currentPlanItemId, // 内部使用的完整planItemId
        learnCompleted: false,
        practiceWordCompleted: false,
        practiceStoryCompleted: false,
        reviewKnownWordCompleted: false,
        reviewPronunciationWordCompleted: false,
        quizCompleted: false,
      });
    }

    // 3. 根据查询到的记录更新进度状态
    if (records && records.length > 0) {
      records.forEach(record => {
        if (progressMap.has(record.planItemId)) {
          const currentDayProgress = progressMap.get(record.planItemId);
          switch (record.contentType) {
            case 'learn':
              currentDayProgress.learnCompleted = true;
              break;
            case 'practice-pronunciation-word':
              currentDayProgress.practiceWordCompleted = true;
              break;
            case 'practice-pronunciation-story':
              currentDayProgress.practiceStoryCompleted = true;
              break;
            case 'review-known-word':
              currentDayProgress.reviewKnownWordCompleted = true;
              break;
            case 'review-pronunciation-word':
              currentDayProgress.reviewPronunciationWordCompleted = true;
              break;
            case 'quiz':
              currentDayProgress.quizCompleted = true; // 只要有一条quiz记录就算完成
              break;
          }
        } else {
          // 这通常不应该发生，因为我们已经根据 plan_day_xxx 格式初始化了 map
          console.warn(`[云函数] 记录的 planItemId "${record.planItemId}" 不在预期的 ${totalDays} 天的 Map 中`);
        }
      });
    }
    
    // 将 Map 转换为数组返回，确保顺序
    const progressList = Array.from(progressMap.values()).sort((a, b) => a.day - b.day);

    console.log(`[云函数] 为用户 ${openid} 和计划 ${planId} 生成了 ${progressList.length} 条进度项`);

    return {
      errCode: 0,
      errMsg: '成功获取所有天数进度',
      progressList: progressList
    }

  } catch (err) {
    console.error('[云函数] duo_abc_record_get_progress_all_days 执行出错:', err)
    return {
      errCode: -3,
      errMsg: err.message || '获取所有天数进度失败',
      progressList: [] // 返回空数组，让前端可以处理
    }
  }
}