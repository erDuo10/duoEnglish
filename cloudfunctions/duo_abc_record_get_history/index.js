// 云函数入口文件
const cloud = require('wx-server-sdk')

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV }) // 使用当前云环境
const db = cloud.database()
const _ = db.command
// const $ = db.command.aggregate // 聚合操作符在此版本中不再直接用于详情查询

// 云函数入口函数
exports.main = async (event, context) => {
  const wxContext = cloud.getWXContext()
  const openid = wxContext.FROM_OPENID || wxContext.OPENID

  const {
    recordId,     // 要查询的单条记录的 _id
    contentType,  // 要查询的内容类型 (例如 'quiz')
    limit = 10,   // 列表查询时，返回数量限制
    skip = 0,     // 列表查询时，跳过数量
    brief = false // 列表查询时，是否只返回简要信息
  } = event

  try {
    // --- 情况一：查询单条记录详情 (测验历史详情) ---
    if (recordId) {
      console.log(`[getHistory-detail] Fetching history detail for recordId: ${recordId} by openid: ${openid}`);
      
      // 1. 直接根据 recordId 和 openid 查询学习记录
      const recordRes = await db.collection('duo_abc_learning_records')
        .where({
          _id: recordId,
          _openid: openid // 确保是当前用户的记录
        })
        .limit(1) 
        .get();

      if (!recordRes.data || recordRes.data.length === 0) {
        return { code: 404, message: '记录未找到或无权访问' };
      }

      let record = recordRes.data[0];
      console.log(`[getHistory-detail] Found record:`, JSON.stringify(record));

      // 2. 动态重建题目详情 (仅当记录是 'quiz' 类型且包含必要信息)
      if (record.contentType === 'quiz' && record.questionsInThisAttempt && Array.isArray(record.questionsInThisAttempt) && record.questionsInThisAttempt.length > 0 && record.userAnswers) {
        const allAtomicIds = record.questionsInThisAttempt.filter(id => id && typeof id === 'string'); // 过滤无效ID

        if (allAtomicIds.length === 0) {
          console.warn(`[getHistory-detail] No valid atomicIds found in questionsInThisAttempt for record ${recordId}.`);
          record.answerDetails = [];
          record.reconstruction_error = '记录中无有效题目ID';
        } else {
          console.log(`[getHistory-detail] Attempting to batch fetch ${allAtomicIds.length} atomic questions for record ${recordId}. IDs: ${allAtomicIds.join(', ')}`);
          try {
            const atomicQuestionsRes = await db.collection('duo_abc_quiz_atomic_questions')
              .where({
                _id: _.in(allAtomicIds)
              })
              .get();

            const fetchedQuestionsMap = new Map();
            if (atomicQuestionsRes.data && atomicQuestionsRes.data.length > 0) {
              atomicQuestionsRes.data.forEach(q => fetchedQuestionsMap.set(q._id, q));
              console.log(`[getHistory-detail] Successfully fetched ${fetchedQuestionsMap.size} atomic questions from database.`);
            } else {
              console.warn(`[getHistory-detail] Batch fetch returned no data for IDs: ${allAtomicIds.join(', ')}`);
            }

            const reconstructedQuestionDetails = [];
            // 再次遍历原始 record.questionsInThisAttempt 以保持顺序
            for (const atomicId of record.questionsInThisAttempt) { 
              if (!atomicId || typeof atomicId !== 'string') {
                console.warn(`[getHistory-detail] Invalid or empty atomicId encountered in original list: ${atomicId}. Skipping.`);
                reconstructedQuestionDetails.push({
                  questionId: String(atomicId || 'invalid_id'),
                  question_stem: `无效的题目ID (${String(atomicId || 'null').slice(-4)}...)`,
                  options: [],
                  is_correct: false,
                  user_answer_value: record.userAnswers ? record.userAnswers[atomicId] : null,
                  explanation: '题目ID格式无效，无法加载'
                });
                continue;
              }

              const atomicQ = fetchedQuestionsMap.get(atomicId);
              const userAnswerValue = record.userAnswers[atomicId];

              if (atomicQ) {
                reconstructedQuestionDetails.push({
                  questionId: atomicQ._id,
                  question_type: atomicQ.question_type,
                  question_stem: atomicQ.question_stem,
                  question_word_template: atomicQ.question_word_template,
                  options: atomicQ.options,
                  correct_answer_value: atomicQ.correct_answer_value,
                  user_answer_value: userAnswerValue !== undefined ? userAnswerValue : null,
                  is_correct: userAnswerValue === atomicQ.correct_answer_value,
                  explanation: atomicQ.explanation || ''
                });
              } else {
                // 如果在批量查询结果中未找到该ID对应的题目
                console.warn(`[getHistory-detail] Atomic question with ID: ${atomicId} not found in batch fetch result. User answer was: ${userAnswerValue}`);
                reconstructedQuestionDetails.push({
                  questionId: atomicId,
                  question_stem: '此题目信息已失效或被删除 (批量查询未返回)',
                  options: [],
                  is_correct: false,
                  user_answer_value: userAnswerValue !== undefined ? userAnswerValue : null,
                  explanation: '原始题目数据无法加载 (批量查询未返回此ID)'
                });
              }
            }
            record.answerDetails = reconstructedQuestionDetails;
            console.log(`[getHistory-detail] Reconstructed ${reconstructedQuestionDetails.length} question details after batch fetch.`);

          } catch (batchFetchErr) {
            console.error(`[getHistory-detail] Error during batch fetching atomic questions for record ${recordId}. IDs: ${allAtomicIds.join(', ')}. Error:`, batchFetchErr);
            // 出错时，为所有题目生成错误提示，以保持与之前行为某种程度的一致性
            record.answerDetails = record.questionsInThisAttempt.map(id => ({
              questionId: id,
              question_stem: `批量加载题目 (${String(id || 'err_id').slice(-4)}...) 失败`,
              options: [],
              is_correct: false,
              user_answer_value: record.userAnswers ? record.userAnswers[id] : null,
              explanation: `批量加载题目时发生错误 (${batchFetchErr.name || 'UnknownError'})`
            }));
            record.reconstruction_error = '批量加载题目详情失败';
          }
        }
      } else if (record.contentType === 'quiz') {
        // 是测验记录，但缺少重建题目所需的信息
        console.warn(`[getHistory-detail] Quiz record ${recordId} is missing questionsInThisAttempt or userAnswers. Cannot reconstruct questions.`);
        record.answerDetails = []; // 设置为空数组，避免前端出错
        record.reconstruction_error = '缺少题目重建所需数据'; // 添加一个错误提示字段
      }

      // 格式化日期 (保持不变)
      record.date = record.createdAt ? new Date(record.createdAt).toLocaleDateString() : '未知日期';

      return {
        code: 0,
        message: '获取详情成功',
        data: { record }
      };
    }
    // --- 情况二：查询历史记录列表 (逻辑基本保持不变) ---
    else {
      console.log(`[getHistory-list] Fetching history list for contentType: ${contentType}, brief: ${brief}, limit: ${limit}, skip: ${skip}`);
      const query = {
        _openid: openid
      };
      if (contentType) {
        query.contentType = contentType;
      }

      let projection = {}; 
      if (brief) {
        projection = {
          _id: 1,
          quizTitle: 1,
          score: 1,
          createdAt: 1,
          correctCount: 1, 
          totalCount: 1   
        };
      }

      const res = await db.collection('duo_abc_learning_records')
        .where(query)
        .orderBy('createdAt', 'desc') 
        .skip(skip)
        .limit(limit)
        .field(projection) 
        .get();

      const list = res.data.map(item => {
        if (item.createdAt) {
          item.date = new Date(item.createdAt).toLocaleDateString();
          if (brief && item.createdAt) { // 只有 brief 模式下才删除原始 createdAt
             // delete item.createdAt; // 注意：如果其他地方依赖原始时间戳，不要删除
          }
        }
        // 为了前端使用方便，通常会将 _id 映射为 id
        if (item._id) { 
            item.id = item._id;
            // delete item._id; // 根据前端是否直接使用 _id 决定是否删除
        }
        return item;
      });
      
      console.log(`[getHistory-list] Found ${list.length} records.`);
      return {
        code: 0,
        message: '获取列表成功',
        data: {
          list: list,
          total: list.length, // 注意：这里返回的是当前查询批次的总数，不是数据库中满足条件的总记录数。
                            // 如需真实 total, 需要额外 count() 查询。
          limit: limit,
          skip: skip
        }
      };
    }
  } catch (err) {
    console.error('[getHistory] Error fetching history records:', err);
    return {
      code: -1,
      message: '数据库查询失败: ' + err.message,
      error: err
    };
  }
}