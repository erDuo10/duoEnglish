// 云函数入口文件
const cloud = require('wx-server-sdk')

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV }) // 使用当前云环境
const db = cloud.database()

// 云函数入口函数
exports.main = async (event, context) => {
  const wxContext = cloud.getWXContext()  
  const openid = wxContext.FROM_OPENID || wxContext.OPENID
  
  try {
    // 获取默认学习计划（28天自然拼读入门计划）
    const planId = event.planId || "plan_28days_001"
    
    // 1. 获取学习计划基础信息
    const planRes = await db.collection('duo_abc_learning_plans')
      .doc(planId)
      .get()
    
    if (!planRes.data) {
      return {
        code: 2,
        message: '未找到学习计划详情'
      }
    }
    
    const plan = planRes.data
    
    // 2. 获取学习计划中的所有每日任务
    const dailyItemsRes = await db.collection('duo_abc_learning_plan_items')
      .where({
        plan_id: planId
      })
      .field({
        _id: true,
        day: true,
        title: true,
        description: true
      })
      .get()
    
    // 3. 获取用户学习进度信息（如果有）- 修改为使用duo_abc_user_profiles集合
    let userProgress = {
      current_day: 1,
      completed_days: []
    }
    
    const userProfileRes = await db.collection('duo_abc_user_profiles')
      .where({
        open_id: openid,
        learning_plan_id: planId
      })
      .get()
    
    if (userProfileRes.data && userProfileRes.data.length > 0) {
      // 根据user_profiles集合的数据结构调整
      const userProfile = userProfileRes.data[0];
      
      if (userProfile.progress) {
        userProgress = {
          current_day: userProfile.progress.current_day || 1,
          completed_days: userProfile.progress.completed_days || []
        }
      }
    }
    
    // 4. 组合数据返回
    const result = {
      ...plan,
      current_day: userProgress.current_day,
      completed_days: userProgress.completed_days,
      dailyItems: dailyItemsRes.data || []
    }
    
    return {
      code: 0,
      data: result
    }
    
  } catch (err) {
    console.error(err)
    return {
      code: -1,
      message: '系统错误',
      error: err
    }
  }
}