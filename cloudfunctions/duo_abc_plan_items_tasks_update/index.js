// 云函数入口文件
const cloud = require('wx-server-sdk')

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV }) // 使用当前云环境

const db = cloud.database()
const _ = db.command

/**
 * 处理单个学习计划项的 Task 更新逻辑
 * @param {object} plan - 单个学习计划文档，至少包含 _id, day, tasks
 */
async function processSinglePlan(plan) {
  const { _id: planId, day, tasks: originalTasks = [] } = plan;
  console.log(`[处理中] Day ${day} (ID: ${planId})`);

  try {
    // 3. 筛选 Phonics 任务并提取 ID (逻辑同前)
    const originalPhonicsTasks = [];
    let phonicsContentIds = [];
    originalTasks.forEach(task => {
      if (task.type === 'phonics' && task.content_ids && task.content_ids.length > 0) {
        originalPhonicsTasks.push(task);
        phonicsContentIds = phonicsContentIds.concat(task.content_ids);
      }
    });
    phonicsContentIds = [...new Set(phonicsContentIds)]; // 去重
    console.log(`  [Day ${day}] Phonics 任务数: ${originalPhonicsTasks.length}, Content IDs: ${phonicsContentIds.length}`);

    let newWordsTask = null;
    let allPhonicsExamples = [];
    let wordsPhonicsExamples = [];
    let phonicsRuleDetails = []; // 用于构建 words task title

    // 4. & 5. 查询拼读规则并生成 "Words" 任务 (逻辑同前)
    if (phonicsContentIds.length > 0) {
      const phonicsRulesRes = await db.collection('duo_abc_phonics_rules')
        .where({ _id: _.in(phonicsContentIds) })
        .field({ _id: true, letter: true, phonetic: true, examples: true })
        .limit(500) // 根据实际情况调整上限
        .get();

      if (phonicsRulesRes.data && phonicsRulesRes.data.length > 0) {
        const phonicsRules = phonicsRulesRes.data;
        console.log(`  [Day ${day}] 查询到 ${phonicsRules.length} 条拼读规则`);

        phonicsRules.forEach(rule => {
          phonicsRuleDetails.push(`${rule.letter || ''}-${rule.phonetic || ''}`);
          if (rule.examples && Array.isArray(rule.examples)) {
            allPhonicsExamples = allPhonicsExamples.concat(rule.examples);
            wordsPhonicsExamples = wordsPhonicsExamples.concat(rule.examples[0]);
          }
        });

        if (allPhonicsExamples.length > 0) {
           const wordsTitle = `${phonicsRuleDetails.join(' 和 ')} 拼读单词`;
           let wordsSubTitle = wordsPhonicsExamples.join(', ');
           wordsSubTitle += ` 等 ${allPhonicsExamples.length}个单词`;

           newWordsTask = {
             type: "words",
             title: wordsTitle,
             sub_title: wordsSubTitle,
             duration: 30.0, // 可根据需要调整
             points: 20.0     // 可根据需要调整
           };
           console.log(`  [Day ${day}] 'Words' 任务已生成`);
        } else {
            // 备用逻辑：即使没有 examples，也可能需要生成 Words 任务
            const wordsTitle = `${phonicsRuleDetails.join(' 和 ')} 拼读单词`;
            newWordsTask = {
                type: "words",
                title: wordsTitle,
                sub_title: `学习 ${phonicsRuleDetails.join(' 和 ')} 相关单词`, // 备用 sub_title
                duration: 30.0,
                points: 20.0
            };
            console.log(`  [Day ${day}] 'Words' 任务已生成 (无 examples)`);
        }
      } else {
          console.log(`  [Day ${day}] 警告: 未查询到 ID 为 [${phonicsContentIds.join(', ')}] 的拼读规则`);
      }
    } else {
       console.log(`  [Day ${day}] 无 Phonics Content IDs, 跳过 'Words' 任务生成`);
    }


    let newStoryTask = null;
    // 6. & 7. 查询故事并生成 "Story" 任务 (逻辑同前)
    // 注意：这里假设 story 和 plan 是通过 day 关联的
    const storyRes = await db.collection('duo_abc_stories')
      .where({ day: day })
      .limit(1)
      .field({ _id: true, title: true, summary: true })
      .get();

    if (storyRes.data && storyRes.data.length > 0) {
      const story = storyRes.data[0];
      console.log(`  [Day ${day}] 查询到故事: ID=${story._id}`);
      newStoryTask = {
        type: "story",
        title: story.title || "今日故事",
        sub_title: story.summary || "阅读今天的故事",
        content_ids: [story._id],
        duration: 20.0, // 可根据需要调整
        points: 15.0     // 可根据需要调整
      };
      console.log(`  [Day ${day}] 'Story' 任务已生成`);
    } else {
        console.log(`  [Day ${day}] 未找到对应的故事`);
    }

    // 8. 组合新的 Tasks 数组 (逻辑同前)
    const finalTasks = [];
    finalTasks.push(...originalPhonicsTasks);
    if (newWordsTask) {
      finalTasks.push(newWordsTask);
    }
    if (newStoryTask) {
      finalTasks.push(newStoryTask);
    }
    console.log(`  [Day ${day}] 新的任务数组组合完成，总任务数: ${finalTasks.length}`);

    // 9. 更新学习计划
    // 对比新旧 tasks，如果完全相同则跳过更新，减少不必要的写操作
    if (JSON.stringify(originalTasks) === JSON.stringify(finalTasks)) {
        console.log(`  [Day ${day}] Tasks 无变化，跳过更新。`);
        return { success: true, day: day, message: 'Tasks unchanged' };
    }

    const updateRes = await db.collection('duo_abc_learning_plan_items')
      .doc(planId)
      .update({
        data: {
          tasks: finalTasks
        }
      });

    console.log(`  [Day ${day}] 更新结果:`, updateRes.stats);

    if (updateRes.stats.updated > 0) {
       console.log(`  [成功] Day ${day} (ID: ${planId}) 更新成功`);
       return { success: true, day: day, planId: planId };
    } else {
       // 理论上如果前面判断了 tasks 变化，这里应该更新成功，除非文档被删了等意外情况
       console.warn(`  [警告] Day ${day} (ID: ${planId}) 更新操作返回 updated=0，可能存在并发问题或文档不存在`);
       // 仍然返回成功，因为逻辑上尝试了更新，但可以添加警告信息
       return { success: true, day: day, planId: planId, message: 'Update stats returned 0, might indicate no change or issue.'};
    }

  } catch (err) {
    console.error(`[错误] 处理 Day ${day} (ID: ${planId}) 时发生异常:`, err);
    // 抛出错误，让 Promise.allSettled 捕获为 rejected状态
    throw new Error(`Day ${day}: ${err.message || err}`);
  }
}


// 云函数主入口函数
exports.main = async (event, context) => {
  console.log("开始批量更新所有学习计划的 Tasks...");

  try {
    // 1. 查询所有学习计划项的基础信息 (_id, day, tasks)
    // 注意：如果计划项非常多，这里可能需要分批获取
    const MAX_LIMIT = 100; // 云函数单次查询上限，可根据需要调整
    let allPlans = [];
    let skip = 0;
    let currentBatch;

    console.log("查询所有学习计划...");
    do {
        currentBatch = await db.collection('duo_abc_learning_plan_items')
            .field({ _id: true, day: true, tasks: true })
            .skip(skip)
            .limit(MAX_LIMIT)
            .get();
        allPlans = allPlans.concat(currentBatch.data);
        skip += currentBatch.data.length;
        console.log(`  已获取 ${allPlans.length} 条计划...`);
    } while (currentBatch.data.length === MAX_LIMIT); // 如果本次获取满了上限，可能还有更多

    const totalPlans = allPlans.length;
    console.log(`查询完成，共找到 ${totalPlans} 条学习计划。`);

    if (totalPlans === 0) {
      return { success: true, message: "没有找到任何学习计划项，无需更新。" };
    }

    // 2. 为每个计划项创建一个处理 Promise
    const processingPromises = allPlans.map(plan => processSinglePlan(plan));

    // 3. 使用 Promise.allSettled 并发执行所有处理任务
    console.log(`开始并发处理 ${totalPlans} 条计划...`);
    const results = await Promise.allSettled(processingPromises);
    console.log("所有计划处理完成。");

    // 4. 统计和整理结果
    let successCount = 0;
    const failedItems = [];
    const unchangedItems = [];

    results.forEach((result, index) => {
      const planInfo = allPlans[index]; // 获取对应的计划信息
      if (result.status === 'fulfilled') {
         // 即使 fulfilled，也检查内部返回的 success 标志和 message
         if (result.value.success) {
             successCount++;
             if (result.value.message === 'Tasks unchanged') {
                 unchangedItems.push({ day: planInfo.day, planId: planInfo._id });
             }
             // 成功的日志在 processSinglePlan 内部打印了
         } else {
             // 这种情况理论上较少，除非 processSinglePlan 内部逻辑返回 success: false
             failedItems.push({ day: planInfo.day, planId: planInfo._id, error: result.value.error || 'Unknown fulfillment error' });
             console.error(`[失败] Day ${planInfo.day} (ID: ${planInfo._id}) 处理完成但标记为失败: ${result.value.error}`);
         }
      } else { // status === 'rejected'
        failedItems.push({ day: planInfo.day, planId: planInfo._id, error: result.reason.message || result.reason });
        // 失败的详细日志也在 processSinglePlan 的 catch 块里打印了
        console.error(`[失败] Day ${planInfo.day} (ID: ${planInfo._id}) 处理过程中抛出异常。`);
      }
    });

    // 5. 返回汇总结果
    const summary = {
      totalPlans: totalPlans,
      processedSuccessfully: successCount,
      unchanged: unchangedItems.length,
      failed: failedItems.length,
      failedItems: failedItems // 包含失败的具体项和原因
    };

    console.log("批量更新任务总结:", summary);

    return {
      success: failedItems.length === 0, // 仅当所有项都处理成功时，整体算成功
      summary: summary
    };

  } catch (err) {
    console.error("批量更新过程中发生顶层错误:", err);
    return {
      success: false,
      error: `批量更新过程中发生错误: ${err.message || err}`
    };
  }
}