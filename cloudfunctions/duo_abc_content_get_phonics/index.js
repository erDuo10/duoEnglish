// 云函数入口文件
const cloud = require('wx-server-sdk')

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })
const db = cloud.database()

// 云函数入口函数
exports.main = async (event, context) => {
  try {
    const {
      type,          // 类型过滤 (可选)
      subtype,       // 子类型过滤 (可选)
      letter,        // 字母过滤 (可选)
      limit = 20,    // 返回数量限制
      skip = 0,      // 跳过数量
      id,            // 查询特定ID (可选)
      ids,           // 查询多个ID (可选)
      orderBy = 'order' // 排序字段 (默认按order排序)
    } = event
    
    // 如果提供了ids，优先使用ids进行批量查询
    if (ids && Array.isArray(ids) && ids.length > 0) {
      const result = await db.collection('duo_abc_phonics_rules')
        .where({
          _id: db.command.in(ids)
        })
        .get()
      
      return {
        code: 0,
        message: '获取拼读规则成功',
        data: {
          list: result.data,
          total: result.data.length
        }
      }
    }
    
    // 如果提供了ID，直接查询单条记录
    if (id) {
      const result = await db.collection('duo_abc_phonics_rules')
        .doc(id)
        .get()
      
      return {
        code: 0,
        message: '获取拼读规则成功',
        data: result.data
      }
    }
    
    // 构建查询条件
    let query = db.collection('duo_abc_phonics_rules')
    
    if (type) {
      query = query.where({
        type: type
      })
    }
    
    if (subtype) {
      query = query.where({
        subtype: subtype
      })
    }
    
    if (letter) {
      query = query.where({
        letter: letter
      })
    }
    
    // 获取总数
    const countResult = await query.count()
    const total = countResult.total
    
    // 查询数据
    const result = await query
      .orderBy(orderBy, 'asc')
      .skip(skip)
      .limit(limit)
      .get()
    
    return {
      code: 0,
      message: '获取拼读规则成功',
      data: {
        list: result.data,
        total,
        skip,
        limit
      }
    }
  } catch (error) {
    console.error('获取拼读规则错误:', error)
    return {
      code: -1,
      message: '系统错误:' + error.message,
      data: null
    }
  }
}