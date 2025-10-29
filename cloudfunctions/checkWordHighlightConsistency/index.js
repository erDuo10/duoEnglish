// 云函数入口文件
const cloud = require('wx-server-sdk')

// 初始化 cloud
cloud.init({
  // API 调用都保持和云函数当前所在环境一致
  // 如果是旧版本 Tencent Cloud SCF，可能需要手动指定 env: 'your-env-id'
  env: cloud.DYNAMIC_CURRENT_ENV
})

const db = cloud.database()
const _ = db.command
const MAX_LIMIT = 100 // 云函数单次查询的最大记录数

/**
 * 校验方法 A:
 * 遍历 duo_abc_highlights 表中的所有记录。
 * 对于每条记录 h_record (包含 h_record._id, h_record.word, h_record.phonics_rule_id)：
 *   查询 duo_abc_words 表，条件为 word: h_record.word 且 phonics_rule_id: h_record.phonics_rule_id。
 *   如果查询结果 w_records 不为空：
 *     比较 w_records.data[0]._id 是否等于 h_record._id。
 *     如果不相等，记录不一致。
 *     如果查询结果有多条，也记录下来，这表明 duo_abc_words 中 (word, phonics_rule_id) 组合不唯一。
 *   如果查询结果为空，记录在 duo_abc_words 中未找到对应项。
 */
exports.main = async (event, context) => {
  console.log("开始执行数据一致性校验 (方法 A)...");

  let skipHighlights = 0;
  let hasMoreHighlights = true;

  const inconsistencies = {
    idMismatches: [], // (word, phonics_rule_id) 匹配，但 _id 不匹配
    missingInWords: [], // highlights 中的记录，在 words 中基于 (word, phonics_rule_id) 未找到
    multipleMatchesInWords: [], // highlights 中的 (word, phonics_rule_id)，在 words 中找到多条 (这本身是 words 表的问题)
    errorsInProcessing: [] // 处理过程中的其他错误
  };
  let processedHighlightsCount = 0;
  let checkedHighlightsCount = 0;

  while (hasMoreHighlights) {
    try {
      console.log(`正在从 duo_abc_highlights 获取数据，skip: ${skipHighlights}`);
      const highlightsRes = await db.collection('duo_abc_highlights')
        .skip(skipHighlights)
        .limit(MAX_LIMIT)
        .field({
          _id: true,
          word: true,
          phonics_rule_id: true
        })
        .get();

      if (highlightsRes.data.length === 0) {
        hasMoreHighlights = false;
        break;
      }

      const currentHighlightsBatch = highlightsRes.data;
      processedHighlightsCount += currentHighlightsBatch.length;
      console.log(`获取到 ${currentHighlightsBatch.length} 条高亮数据进行校验。`);

      for (const h_record of currentHighlightsBatch) {
        checkedHighlightsCount++;
        if (!h_record.word || !h_record.phonics_rule_id) {
          console.warn(`高亮记录 ${h_record._id} 缺少 word 或 phonics_rule_id，跳过校验。`);
          inconsistencies.errorsInProcessing.push({
            highlight_record: h_record,
            reason: `高亮记录 ${h_record._id} 缺少 word 或 phonics_rule_id`
          });
          continue;
        }

        // 根据 highlights 表的 word 和 phonics_rule_id 查询 words 表
        const wordsRes = await db.collection('duo_abc_words')
          .where({
            word: h_record.word,
            phonics_rule_id: h_record.phonics_rule_id
          })
          .field({
            _id: true // 只需要 _id 进行比较
          })
          .get();

        if (wordsRes.data.length === 0) {
          // 情况 1: 在 duo_abc_words 中未找到对应的 (word, phonics_rule_id)
          inconsistencies.missingInWords.push({
            highlight_id: h_record._id,
            word: h_record.word,
            phonics_rule_id: h_record.phonics_rule_id,
            details: "在 duo_abc_words 表中未找到具有相同 word 和 phonics_rule_id 的记录。"
          });
        } else if (wordsRes.data.length === 1) {
          // 情况 2: 在 duo_abc_words 中找到唯一一条记录
          const w_record = wordsRes.data[0];
          if (w_record._id !== h_record._id) {
            // _id 不匹配
            inconsistencies.idMismatches.push({
              highlight_id: h_record._id,
              word: h_record.word,
              phonics_rule_id: h_record.phonics_rule_id,
              words_table_id: w_record._id,
              details: "_id 不匹配。"
            });
          }
          // 如果 _id 相同，则是正常的，无需记录
        } else {
          // 情况 3: 在 duo_abc_words 中找到多条具有相同 (word, phonics_rule_id) 的记录
          // 这表明 duo_abc_words 表本身可能存在数据冗余或 _id 生成逻辑问题
          inconsistencies.multipleMatchesInWords.push({
            highlight_id: h_record._id, // 参考的 highlights 表记录
            word: h_record.word,
            phonics_rule_id: h_record.phonics_rule_id,
            found_words_ids: wordsRes.data.map(item => item._id),
            details: "在 duo_abc_words 表中找到多条具有相同 word 和 phonics_rule_id 的记录。"
          });
        }
      }

      skipHighlights += currentHighlightsBatch.length;

    } catch (err) {
      console.error(`处理 duo_abc_highlights 批次 (skip: ${skipHighlights}) 失败:`, err);
      inconsistencies.errorsInProcessing.push({
        error_message: err.toString(),
        skip: skipHighlights,
        reason: "获取或处理 highlights 批次数据时出错"
      });
      // 如果希望出错时停止，可以设置 hasMoreHighlights = false; 并 rethrow err 或返回错误
      // 这里选择记录错误并尝试继续处理（如果错误不是致命的）
      // 但如果错误是db连接等问题，可能循环会持续失败
      // 考虑更健壮的错误处理，例如连续失败N次后终止
      // 为了简单起见，这里仅记录
      hasMoreHighlights = false; // 发生错误，停止后续批次
    }
  }

  const totalIssues = inconsistencies.idMismatches.length +
                      inconsistencies.missingInWords.length +
                      inconsistencies.multipleMatchesInWords.length +
                      inconsistencies.errorsInProcessing.length;

  const summary = {
    message: totalIssues > 0 ? "数据一致性校验完成，发现潜在问题。" : "数据一致性校验完成，未发现明显问题。",
    processedHighlightsCount: processedHighlightsCount, // 从 highlights 表读取的总记录数
    checkedHighlightsCount: checkedHighlightsCount, // 实际参与校验的 highlights 记录数 (排除了缺少关键字段的)
    totalIssuesFound: totalIssues,
    inconsistencies: inconsistencies
  };

  console.log("校验结果:", JSON.stringify(summary, null, 2));

  return summary;
}