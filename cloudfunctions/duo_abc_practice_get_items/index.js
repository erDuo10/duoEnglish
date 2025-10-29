// 云函数入口文件
const cloud = require('wx-server-sdk')

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV }) // 使用当前云环境

const db = cloud.database()
// const _ = db.command // 如果不再需要复杂的查询条件，可以注释掉

// 云函数入口函数
exports.main = async (event, context) => {
  // const wxContext = cloud.getWXContext() // 如果不需要 WX Context 信息，可以注释掉
  // const { currentDay } = event // 移除 currentDay 的使用

  // --- 1. 构建查询条件 ---
  // 由于需求变更为获取所有练习计划项，不再需要基于 currentDay 的动态查询条件
  const queryCondition = {} // 查询条件置空，表示查询所有记录

  try {
    // --- 2. 查询 learning_plan_items 集合 ---
    const planItemsRes = await db.collection('duo_abc_learning_plan_items')
      .where(queryCondition) // 应用空查询条件
      .orderBy('day', 'asc') // 修改为按 day 升序排序
      .get()

    if (!planItemsRes.data || planItemsRes.data.length === 0) {
      return {
        code: 0,
        message: '未找到相关的练习计划项', // 保持原有提示，即使是查询所有，也可能为空
        data: []
      }
    }

    // --- 3. 过滤每个计划项的 tasks 数组 ---
    // 这部分逻辑保持不变，因为仍然需要确保 tasks 只包含 'phonics' 或 'story'
    const filteredPlanItems = planItemsRes.data.map(item => {
      if (Array.isArray(item.tasks)) {
        // 只保留 type 为 'phonics' 或 'story' 的任务
        const filteredTasks = item.tasks.filter(task => 
          task && (task.type === 'phonics' || task.type === 'story')
        )
        // 返回包含过滤后 tasks 的 item 对象副本
        return { ...item, tasks: filteredTasks }
      }
      // 如果 tasks 不是数组或不存在，返回原始 item (tasks 为空或不存在)
      return { ...item, tasks: [] }
    }).filter(item => item.tasks.length > 0) // --- 4. 过滤掉 tasks 为空的计划项 ---

    // --- 5. 返回处理后的结果 ---
    // 排序已在数据库查询时完成 (升序)
    return {
      code: 0,
      message: '获取练习任务成功',
      data: filteredPlanItems
    }

  } catch (error) {
    console.error('获取练习任务失败:', error)
    return {
      code: 500,
      message: `获取练习任务失败: ${error.message || '数据库查询错误'}`,
      error: error
    }
  }
}