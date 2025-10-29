// cloudfunctions/duo_abc_content_get_stories/index.js
const cloud = require('wx-server-sdk');

cloud.init({
  env: cloud.DYNAMIC_CURRENT_ENV
});

const db = cloud.database();
const _ = db.command;

exports.main = async (event, context) => {
  const wxContext = cloud.getWXContext();
  const openid = wxContext.FROM_OPENID || wxContext.OPENID;
  
  const {
    difficulty,   // 按难度筛选 (可选)
    tags,         // 按标签筛选 (可选)
    limit = 20,   // 返回数量限制
    skip = 0,     // 跳过数量
    id,           // 查询特定ID (可选)
    ids           // 查询多个ID (可选)
  } = event;
  
  try {
    // 如果提供了ids，优先使用ids进行批量查询
    if (ids && Array.isArray(ids) && ids.length > 0) {
      const result = await db.collection('duo_abc_stories')
        .where({
          _id: db.command.in(ids)
        })
        .get();
      
      return {
        code: 0,
        message: '获取故事列表成功',
        data: {
          list: result.data,
          total: result.data.length
        }
      };
    }
    
    // 如果提供了ID，直接查询单条记录
    if (id) {
      const result = await db.collection('duo_abc_stories')
        .doc(id)
        .get();
      
      return {
        code: 0,
        message: '获取故事成功',
        data: result.data
      };
    }
    
    // 构建查询条件
    let query = db.collection('duo_abc_stories');
    const whereCondition = {};
    
    if (difficulty) {
      whereCondition.difficulty = difficulty;
    }
    
    if (tags && tags.length > 0) {
      whereCondition.tags = _.in(tags);
    }
    
    if (Object.keys(whereCondition).length > 0) {
      query = query.where(whereCondition);
    }
    
    // 获取总数
    const countResult = await query.count();
    const total = countResult.total;
    
    // 查询数据
    const storiesRes = await query
      .orderBy('difficulty', 'asc')
      .skip(skip)
      .limit(limit)
      .get();
      
    return {
      code: 0,
      message: '获取故事列表成功',
      data: {
        list: storiesRes.data,
        total,
        skip,
        limit
      }
    };
  } catch (err) {
    console.error('获取故事列表错误:', err);
    return {
      code: -1,
      message: '系统错误:' + err.message,
      data: null
    };
  }
};