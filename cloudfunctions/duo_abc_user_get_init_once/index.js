// 云函数入口文件
const cloud = require('wx-server-sdk')

// 初始化云环境，使用当前云环境配置
// 以确保数据库等资源访问的正确性。
// 为保持与您项目中其他云函数一致，此处暂时注释掉 DYNAMIC_CURRENT_ENV，并使用您项目中的固定环境ID。
// cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV }) // 请确保这个环境ID是您项目当前使用的正确环境

const db = cloud.database()
const _ = db.command // 如果需要用到数据库操作符

// 云函数入口函数
exports.main = async (event, context) => {
  const wxContext = cloud.getWXContext()
  const openid = wxContext.FROM_OPENID || wxContext.OPENID

  if (!openid) {
    console.error('错误：无法获取用户 OPENID')
    return {
      code: -1, // 定义为-1表示操作失败或错误
      message: '无法获取用户标识 (OPENID)',
      data: null,
    }
  }

  try {
    // 1. 尝试获取用户信息
    console.log(`[duo_abc_user_get_init_once] 用户 ${openid}: 开始查询用户信息...`)
    const userQueryResult = await db.collection('duo_abc_user_profiles')
      .where({
        open_id: openid,
      })
      .limit(1) // 确保只查询一条
      .get()

    if (userQueryResult.data && userQueryResult.data.length > 0) {
      // 用户已存在，直接返回用户信息
      console.log(`[duo_abc_user_get_init_once] 用户 ${openid}: 已存在, 直接返回信息.`)
      return {
        code: 0, // 定义为0表示操作成功
        message: '获取用户信息成功',
        data: userQueryResult.data[0],
      }
    } else {
      // 用户不存在，需要初始化
      console.log(`[duo_abc_user_get_init_once] 用户 ${openid}: 不存在, 开始初始化流程...`)

      // 2. 获取默认学习计划
      const plansResult = await db.collection('duo_abc_learning_plans')
        .limit(1) // 假设总是取第一个作为默认计划
        .get()

      if (!plansResult.data || plansResult.data.length === 0) {
        console.error(`[duo_abc_user_get_init_once] 用户 ${openid}: 初始化失败, 无法获取默认学习计划.`)
        return {
          code: -1,
          message: '初始化失败：无法获取默认学习计划',
          data: null,
        }
      }
      const defaultPlanId = plansResult.data[0]._id
      console.log(`[duo_abc_user_get_init_once] 用户 ${openid}: 获取到默认学习计划ID: ${defaultPlanId}`)

      // 3. 准备新用户数据
      const now = new Date()
      // event.userInfo 可能由客户端在调用此云函数时通过 data 参数传入
      // 例如: cloud.callFunction({ name: 'xxx', data: { userInfo: { nickName: 'xx', avatarUrl: 'yy' } } })
      const clientUserInfo = event.userInfo || {}

      const newUserProfile = {
        open_id: openid,
        nick_name: clientUserInfo.nickName || '新用户', // 如果客户端未提供具体用户信息，则使用默认昵称
        avatar_url: clientUserInfo.avatarUrl || '',     // 如果客户端未提供具体用户信息，则使用默认头像
        learning_plan_id: defaultPlanId,
        progress: {
          current_day: 1,
          completed_days: [], // 初始化为空数组
          last_study_time: now,
        },
        statistics: {
          total_study_time: 0,
          completed_phonics: 0,
          mastered_words: 0,
          completed_stories: 0,
        },
        created_at: now,
        updated_at: now,
        // 可选：如果小程序能获取到 unionid 并且在调用时传入，可以记录
        ...(wxContext.UNIONID && { union_id: wxContext.UNIONID }),
      }
      console.log(`[duo_abc_user_get_init_once] 用户 ${openid}: 准备创建用户档案:`, JSON.stringify(newUserProfile))

      // 4. 添加新用户到数据库
      const addUserResult = await db.collection('duo_abc_user_profiles').add({
        data: newUserProfile,
      })

      if (addUserResult && addUserResult._id) {
        // 初始化成功，返回新创建的用户数据（包含 _id）
        newUserProfile._id = addUserResult._id // 将数据库生成的 _id 添加到返回对象中
        console.log(`[duo_abc_user_get_init_once] 用户 ${openid}: 初始化成功, 新用户ID: ${addUserResult._id}`)
        return {
          code: 0,
          message: '用户初始化成功',
          data: newUserProfile,
        }
      } else {
        console.error(`[duo_abc_user_get_init_once] 用户 ${openid}: 添加到数据库失败. addUserResult:`, addUserResult)
        return {
          code: -1,
          message: '用户初始化失败：数据写入错误',
          data: null,
        }
      }
    }
  } catch (error) {
    console.error(`[duo_abc_user_get_init_once] 用户 ${openid}: 处理信息或初始化时发生严重错误:`, error)
    // 避免将详细的数据库错误直接暴露给客户端，可以记录更通用的错误信息
    return {
      code: -1,
      message: '系统内部错误，请稍后再试。错误详情：' + error.message, // error.message 可能包含敏感信息，生产环境需谨慎
      data: null,
    }
  }
}