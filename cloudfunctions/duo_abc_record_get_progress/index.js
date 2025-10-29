// 云函数入口文件
const cloud = require('wx-server-sdk')

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })
const db = cloud.database()
const _ = db.command

// 云函数入口函数
exports.main = async (event, context) => {
  const wxContext = cloud.getWXContext()
  const openid = wxContext.FROM_OPENID || wxContext.OPENID

  if (!openid) {
    return {
      errCode: -1,
      errMsg: 'User not logged in',
      progress: null
    }
  }

  const { planItemId } = event
  if (!planItemId) {
    return {
      errCode: -2,
      errMsg: 'planItemId is required',
      progress: null
    }
  }

  try {
    // 1. 从 planItemId 提取天数
    // e.g., plan_day_002 -> 2
    // e.g., plan_day_028 -> 28
    const dayMatch = planItemId.match(/_(\d+)$/);
    const day = dayMatch ? parseInt(dayMatch[1], 10) : 0;

    // 2. 查询学习记录
    const recordsRes = await db.collection('duo_abc_learning_records')
      .where({
        _openid: openid,
        planItemId: planItemId
      })
      .field({
        contentType: true
      })
      .get()

    const records = recordsRes.data

    // 3. 初始化进度状态
    let progress = {
      day: day,
      learnCompleted: false,
      practiceWordCompleted: false,
      practiceStoryCompleted: false,
      reviewKnownWordCompleted: false,
      reviewPronunciationWordCompleted: false,
      quizCompleted: false,
    }

    // 4. 根据记录更新进度状态
    if (records && records.length > 0) {
      for (const record of records) {
        switch (record.contentType) {
          case 'learn':
            progress.learnCompleted = true
            break
          case 'practice-pronunciation-word':
            progress.practiceWordCompleted = true
            break
          case 'practice-pronunciation-story':
            progress.practiceStoryCompleted = true
            break
          case 'review-known-word':
            progress.reviewKnownWordCompleted = true
            break
          case 'review-pronunciation-word':
            progress.reviewPronunciationWordCompleted = true
            break
          case 'quiz':
            progress.quizCompleted = true // 只要有一条quiz记录就算完成
            break
        }
      }
    }
    
    console.log(`Progress for ${planItemId}, user ${openid}:`, progress);

    return {
      errCode: 0,
      errMsg: 'success',
      progress: progress
    }

  } catch (err) {
    console.error('Error in duo_abc_record_get_progress:', err)
    return {
      errCode: -3,
      errMsg: err.message || 'Failed to get progress',
      progress: null
    }
  }
}