// 云函数入口文件
const cloud = require('wx-server-sdk')

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })
const db = cloud.database()

// 云函数入口函数
exports.main = async (event, context) => {
  try {
    // 获取所有学习计划
    const plans = await db.collection('duo_abc_learning_plans')
      .get()
    
    return {
      code: 0,
      message: '获取学习计划成功',
      data: plans.data
    }
  } catch (error) {
    console.error('获取学习计划错误:', error)
    return {
      code: -1,
      message: '系统错误:' + error.message,
      data: null
    }
  }
}