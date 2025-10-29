// 云函数入口文件
const cloud = require('wx-server-sdk')
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })
const db = cloud.database()
const _ = db.command
const MAX_LIMIT = 100 // 云函数单次查询上限

exports.main = async (event, context) => {
  try {
    let totalUpdated = 0;
    let skip = 0;
    let hasMore = true;

    console.log("开始更新 duo_abc_words 表...");

    while (hasMore) {
      // 1. 从 duo_abc_highlights 获取待更新的数据
      const highlightsRes = await db.collection('duo_abc_highlights')
        .skip(skip)
        .limit(MAX_LIMIT)
        .field({
          _id: true,
          phonics_highlight_parts: true
          // 可以额外获取 word 和 phonics_rule_id 用于日志，但更新时只用 _id 和 phonics_highlight_parts
        })
        .get();

      if (highlightsRes.data.length === 0) {
        hasMore = false;
        break;
      }

      const highlightsToUpdate = highlightsRes.data;
      console.log(`获取到 ${highlightsToUpdate.length} 条高亮数据，当前 skip: ${skip}`);

      for (const highlightItem of highlightsToUpdate) {
        if (!highlightItem._id || !highlightItem.phonics_highlight_parts) {
          console.warn(`跳过无效高亮数据: ${JSON.stringify(highlightItem)}`);
          continue;
        }

        try {
          // 2. 更新 duo_abc_words 表中对应 _id 的记录
          const updateRes = await db.collection('duo_abc_words')
            .doc(highlightItem._id)
            .update({
              data: {
                phonics_highlight_parts: highlightItem.phonics_highlight_parts
              }
            });

          if (updateRes.stats.updated === 1) {
            totalUpdated++;
            // console.log(`成功更新 _id: ${highlightItem._id}`);
          } else if (updateRes.stats.updated === 0) {
            // 这可能意味着 duo_abc_words 中没有这个 _id，或者数据已一致无需更新
            console.warn(`未更新 _id: ${highlightItem._id} (可能不存在于 words 表或数据已一致)`);
          } else {
            console.error(`更新 _id: ${highlightItem._id} 出现异常, stats:`, updateRes.stats);
          }
        } catch (err) {
          console.error(`更新 _id: ${highlightItem._id} 失败:`, err);
          // 记录失败的 _id，后续可以重试或排查
        }
      }
      skip += highlightsToUpdate.length;
    }

    console.log(`更新完成，共更新 ${totalUpdated} 条记录。`);
    return {
      success: true,
      totalUpdated: totalUpdated
    };

  } catch (e) {
    console.error("更新任务执行失败:", e);
    return {
      success: false,
      error: e
    };
  }
}