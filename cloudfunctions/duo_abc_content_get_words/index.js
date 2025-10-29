// 云函数入口文件
const cloud = require('wx-server-sdk')

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })
const db = cloud.database()

// 云函数入口函数
exports.main = async (event, context) => {
  try {
    const {
      phonics_rule_id, // 按拼读规则ID筛选 (可选)
      tags,          // 按标签筛选 (可选)
      difficulty,    // 按难度筛选 (可选)
      limit = 20,    // 返回数量限制
      skip = 0,      // 跳过数量
      id,            // 查询特定ID (可选)
      phonics_rule_ids,           // 查询多个 拼读规则ID (可选)
      keyword        // 搜索关键词 (可选)
    } = event
    
    // 如果提供了ids，优先使用ids进行批量查询
    if (phonics_rule_ids && Array.isArray(phonics_rule_ids) && phonics_rule_ids.length > 0) {
      const result = await db.collection('duo_abc_words')
        .where({
          phonics_rule_id: db.command.in(phonics_rule_ids)
        })
        .get()
      
      return {
        code: 0,
        message: '获取单词列表成功',
        data: {
          list: result.data,
          total: result.data.length
        }
      }
    }
    
    // 如果提供了ID，直接查询单条记录
    if (id) {
      const result = await db.collection('duo_abc_words')
        .doc(id)
        .get()
      
      return {
        code: 0,
        message: '获取单词成功',
        data: result.data
      }
    }
    
    // 构建查询条件
    let query = db.collection('duo_abc_words')
    const _ = db.command
    const whereCondition = {}
    
    if (phonics_rule_id) {
      whereCondition.phonics_rule_id = phonics_rule_id
    }
    
    if (tags && tags.length > 0) {
      whereCondition.tags = _.in(tags)
    }
    
    if (difficulty) {
      whereCondition.difficulty = difficulty
    }
    
    if (keyword) {
      whereCondition.word = db.RegExp({
        regexp: keyword,
        options: 'i'
      })
    }
    
    if (Object.keys(whereCondition).length > 0) {
      query = query.where(whereCondition)
    }
    
    // 获取总数
    const countResult = await query.count()
    const total = countResult.total
    
    // 查询数据
    const result = await query
      .skip(skip)
      .limit(limit)
      .get()
    
    return {
      code: 0,
      message: '获取单词列表成功',
      data: {
        list: result.data,
        total,
        skip,
        limit
      }
    }
  } catch (error) {
    console.error('获取单词列表错误:', error)
    return {
      code: -1,
      message: '系统错误:' + error.message,
      data: null
    }
  }
}