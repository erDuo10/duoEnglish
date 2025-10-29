// 云函数入口文件
const cloud = require('wx-server-sdk');

cloud.init({
  env: cloud.DYNAMIC_CURRENT_ENV // 表示在当前云环境执行，请确保已在project.config.json中配置了正确的env
});

const db = cloud.database();
const _ = db.command;
const MAX_LIMIT = 100; // 云数据库单次查询上限

// 云函数入口函数
exports.main = async (event, context) => {
  console.log('开始更新拼读规则表的 examples 字段...');

  try {
    // 1. 获取所有拼读规则的 _id
    const rulesCollection = db.collection('duo_abc_phonics_rules');
    const countResult = await rulesCollection.count();
    const totalRules = countResult.total;
    console.log(`总共找到 ${totalRules} 条拼读规则。`);

    if (totalRules === 0) {
      return {
        success: true,
        message: '没有拼读规则需要处理。',
        updatedCount: 0,
        failedRules: []
      };
    }

    let rulesToProcess = [];
    const batchTimes = Math.ceil(totalRules / MAX_LIMIT);

    for (let i = 0; i < batchTimes; i++) {
      const batch = await rulesCollection
        .skip(i * MAX_LIMIT)
        .limit(MAX_LIMIT)
        .field({ _id: true }) // 只需要 _id 用于后续查询和更新
        .get();
      rulesToProcess = rulesToProcess.concat(batch.data);
    }

    console.log(`成功获取 ${rulesToProcess.length} 条规则的 _id。`);

    let updatedCount = 0;
    const failedRules = [];
    const wordsCollection = db.collection('duo_abc_words');

    // 2. 为每条规则查找单词并更新 examples
    for (const rule of rulesToProcess) {
      const ruleId = rule._id;
      console.log(`正在处理规则: ${ruleId}`);

      try {
        // 2.1 查询该规则对应的所有单词
        let wordsForThisRule = [];
        const wordsCountResult = await wordsCollection.where({
          phonics_rule_id: ruleId
        }).count();
        const totalWordsForRule = wordsCountResult.total;

        if (totalWordsForRule > 0) {
          const wordsBatchTimes = Math.ceil(totalWordsForRule / MAX_LIMIT);
          for (let j = 0; j < wordsBatchTimes; j++) {
            const wordBatch = await wordsCollection
              .where({
                phonics_rule_id: ruleId
              })
              .skip(j * MAX_LIMIT)
              .limit(MAX_LIMIT)
              .field({ word: true }) // 只需要 word 字段
              .get();
            wordsForThisRule = wordsForThisRule.concat(wordBatch.data);
          }
        }
        
        // 2.2 提取 word 字段构成新的 examples 数组
        const newExamples = wordsForThisRule.map(item => item.word);
        console.log(`规则 ${ruleId} 找到 ${newExamples.length} 个关联单词: ${JSON.stringify(newExamples)}`);

        // 2.3 更新规则表中的 examples 字段
        const updateResult = await rulesCollection.doc(ruleId).update({
          data: {
            examples: newExamples
          }
        });

        if (updateResult.stats.updated === 1) {
          updatedCount++;
          console.log(`规则 ${ruleId} 的 examples 更新成功。`);
        } else {
          console.warn(`规则 ${ruleId} 更新可能未成功，响应:`, updateResult);
          failedRules.push({ ruleId, error: 'Update stats not 1', details: updateResult });
        }
      } catch (err) {
        console.error(`处理规则 ${ruleId} 失败:`, err);
        failedRules.push({ ruleId, error: err.message });
      }
    }

    console.log('所有规则处理完毕。');
    return {
      success: true,
      totalRulesProcessed: rulesToProcess.length,
      updatedCount: updatedCount,
      failedCount: failedRules.length,
      failedRules: failedRules
    };

  } catch (err) {
    console.error('更新拼读规则表 examples 字段时发生严重错误:', err);
    return {
      success: false,
      error: err.message,
      errorMessage: '云函数执行失败，详情请查看日志。'
    };
  }
};