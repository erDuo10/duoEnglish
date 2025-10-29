// 云函数入口文件
const cloud = require('wx-server-sdk')

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV }) // 使用当前云环境
const db = cloud.database()
const _ = db.command

// 云函数入口函数
exports.main = async (event, context) => {
  const wxContext = cloud.getWXContext()
  const openid = wxContext.OPENID // openid 备用，当前逻辑未直接使用

  const { phonics_rule_ids } = event; // 获取关键参数

  try {
    if (phonics_rule_ids && Array.isArray(phonics_rule_ids) && phonics_rule_ids.length > 0) {
      // 1. 根据 phonics_rule_ids 从 'duo_abc_quiz_atomic_questions' 获取所有相关的原子题目
      //    查询条件: 文档中的 'phonics_rule_ids' 数组字段 包含 任何一个 event.phonics_rule_ids 中的元素
      const atomicQuestionsRes = await db.collection('duo_abc_quiz_atomic_questions')
        .where({
          phonics_rule_ids: _.in(phonics_rule_ids)
        })
        .get();

      if (!atomicQuestionsRes.data || atomicQuestionsRes.data.length === 0) {
        return {
          code: 0, // 业务上成功，但无匹配数据
          message: '未找到与指定拼读规则相关的测验题目',
          data: { 
            list: [], 
            total: 0, 
            _id: null, 
            title: `关于 "${phonics_rule_ids.join(', ')}" 的测验`, 
            related_phonics_ids: phonics_rule_ids 
          }
        };
      }

      const allMatchingAtomicQuestions = atomicQuestionsRes.data;

      // 2. 按 original_word_id (源单词ID) 分组原子题目
      const questionsByWord = {};
      allMatchingAtomicQuestions.forEach(q => {
        if (!q.original_word_id) {
          // 容错处理：如果题目缺少 original_word_id，则跳过，并可以记录日志
          console.warn(`原子题目 _id: ${q._id} 缺少 original_word_id，已跳过。`);
          return; 
        }
        if (!questionsByWord[q.original_word_id]) {
          questionsByWord[q.original_word_id] = [];
        }
        questionsByWord[q.original_word_id].push(q);
      });

      // 3. 为每个单词随机选择一个原子题目
      const generatedQuestions = [];
      for (const wordId in questionsByWord) {
        const questionsForThisWord = questionsByWord[wordId];
        if (questionsForThisWord.length > 0) {
          const randomIndex = Math.floor(Math.random() * questionsForThisWord.length);
          generatedQuestions.push(questionsForThisWord[randomIndex]);
        }
      }
      
      // 如果处理后没有有效题目（例如所有题目都缺少 original_word_id）
      if (generatedQuestions.length === 0) {
          return { 
            code: 0, 
            message: '根据拼读规则处理后未生成有效测验题目', 
            data: { 
              list: [], 
              total: 0, 
              _id: null, 
              title: `关于 "${phonics_rule_ids.join(', ')}" 的测验`, 
              related_phonics_ids: phonics_rule_ids 
            } 
          };
      }

      // 4. 打乱最终题目列表的顺序 (可选，但方案中建议)
      generatedQuestions.sort(() => Math.random() - 0.5);

      // 5. 构建成功返回结果
      const quizInstanceId = phonics_rule_ids.join('_') + '_' + Date.now(); // 生成一个临时的测验实例ID
      const quizTitle = `关于 "${phonics_rule_ids.join(', ')}" 的测验`; // 生成测验标题

      return {
        code: 0,
        message: '动态生成测验题目成功',
        data: {
          list: generatedQuestions,
          total: generatedQuestions.length,
          _id: quizInstanceId,
          title: quizTitle,
          related_phonics_ids: phonics_rule_ids // 透传此次测验关联的拼读规则ID
        }
      };
    } 
    // 分支逻辑：缺少必要参数
    else {
      return {
        code: -1,
        message: '缺少必要的参数 (phonics_rule_ids)'
      };
    }
  } catch (err) {
    console.error('处理测验请求失败:', err);
    return {
      code: -1,
      message: '处理测验请求失败: ' + err.message // 返回更具体的错误信息
    };
  }
}