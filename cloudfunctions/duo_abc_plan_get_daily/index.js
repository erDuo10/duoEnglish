// 云函数入口文件
const cloud = require('wx-server-sdk')

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })
const db = cloud.database()

// 云函数入口函数
exports.main = async (event, context) => {
  // 参数验证
  if (!event.planId || !event.day) {
    return {
      code: -1,
      message: '缺少必要参数',
      data: null
    }
  }

  try {
    // 获取指定计划和天数的学习内容
    const planItems = await db.collection('duo_abc_learning_plan_items')
      .where({
        plan_id: event.planId,
        day: parseInt(event.day)
      })
      .get()
    
    if (!planItems.data || planItems.data.length === 0) {
      return {
        code: -1,
        message: '未找到指定天数的学习内容',
        data: null
      }
    }

    // 直接返回查询结果
    return {
      code: 0,
      message: '获取每日任务成功',
      data: planItems.data[0]
    }
  } catch (error) {
    console.error('获取每日任务错误:', error)
    return {
      code: -1,
      message: '系统错误:' + error.message,
      data: null
    }
  }
}

