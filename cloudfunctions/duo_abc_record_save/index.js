const cloud = require('wx-server-sdk');

cloud.init({
    env: cloud.DYNAMIC_CURRENT_ENV
});

const db = cloud.database();
const _ = db.command;

// 定义学习内容类型常量
const CONTENT_TYPES = {
    LEARN: 'learn',
    QUIZ: 'quiz',
    PRACTICE_PRONUNCIATION_WORD: 'practice-pronunciation-word',
    PRACTICE_PRONUNCIATION_STORY: 'practice-pronunciation-story',
    REVIEW_PRONUNCIATION_WORD: 'review-pronunciation-word',
    REVIEW_KNOWN_WORD: 'review-known-word'
};

const LEARNING_TYPE = {
    LEARN: 'learn',
    QUIZ: 'quiz',
    PRACTICE: 'practice',
    REVIEW: 'review'
};

const LEARNING_TYPE_MAP = {
    [CONTENT_TYPES.LEARN]: LEARNING_TYPE.LEARN,
    [CONTENT_TYPES.QUIZ]: LEARNING_TYPE.QUIZ,
    [CONTENT_TYPES.PRACTICE_PRONUNCIATION_WORD]: LEARNING_TYPE.PRACTICE,
    [CONTENT_TYPES.PRACTICE_PRONUNCIATION_STORY]: LEARNING_TYPE.PRACTICE,
    [CONTENT_TYPES.REVIEW_PRONUNCIATION_WORD]: LEARNING_TYPE.REVIEW,
    [CONTENT_TYPES.REVIEW_KNOWN_WORD]: LEARNING_TYPE.REVIEW
};

// 定义保存策略分类
const SAVE_STRATEGIES = {
    ONCE_ONLY: ['learn'], // 只保存一次，重复提交返回已存在
    MULTIPLE_RECORDS: ['quiz'], // 可多次保存，每次创建新记录
    SINGLE_RECORD_WITH_TIMES: [ // 单条记录，更新 times 字段
        'practice-pronunciation-word',
        'practice-pronunciation-story',
        'review-pronunciation-word',
        'review-known-word'
    ]
};

/**
 * 检查记录是否已存在
 * @param {string} openid 用户openid
 * @param {string} contentType 内容类型
 * @param {string} contentId 内容ID
 * @param {string} planId 计划ID
 * @param {number} dayCompleted 完成天数
 * @returns {Object|null} 已存在的记录或null
 */
async function checkExistingRecord(openid, contentType, contentId, planId, dayCompleted) {
    try {
        const query = {
            _openid: openid,
            contentType: contentType,
            contentId: contentId
        };

        // 对于需要按天区分的类型，添加天数条件
        if (planId && typeof dayCompleted === 'number') {
            query.planId = planId;
            query.dayCompleted = dayCompleted;
        }

        const existingRecord = await db.collection('duo_abc_learning_records')
            .where(query)
            .get();

        return existingRecord.data.length > 0 ? existingRecord.data[0] : null;
    } catch (error) {
        console.error('检查已存在记录时发生错误:', error);
        return null;
    }
}

/**
 * 更新记录的完成次数
 * @param {string} recordId 记录ID
 * @param {Object} updateData 更新数据
 * @param {string} openid 用户openid
 * @param {string} planId 计划ID
 * @returns {boolean} 更新是否成功
 */
async function updateRecordTimes(recordId, updateData, openid, planId) {
    try {
        const now = new Date();
        const updateFields = {
            times: _.inc(1), // 增加完成次数
            updatedAt: now,
            lastCompletedAt: now // 记录最后完成时间
        };

        // 如果有新的时长数据，累加到总时长
        if (updateData.duration && typeof updateData.duration === 'number') {
            updateFields.totalDuration = _.inc(updateData.duration);
        }

        await db.collection('duo_abc_learning_records')
            .doc(recordId)
            .update({
                data: updateFields
            });

        console.log(`记录 ${recordId} 的完成次数已更新`);

        // 更新用户学习时长统计
        if (updateData.duration && planId) {
            await updateUserStudyTimeStats(openid, planId, updateData.duration);
        }

        return true;
    } catch (error) {
        console.error('更新记录完成次数时发生错误:', error);
        return false;
    }
}

/**
 * 获取保存策略类型
 * @param {string} contentType 内容类型
 * @returns {string} 保存策略类型
 */
function getSaveStrategy(contentType) {
    if (SAVE_STRATEGIES.ONCE_ONLY.includes(contentType)) {
        return 'ONCE_ONLY';
    } else if (SAVE_STRATEGIES.MULTIPLE_RECORDS.includes(contentType)) {
        return 'MULTIPLE_RECORDS';
    } else if (SAVE_STRATEGIES.SINGLE_RECORD_WITH_TIMES.includes(contentType)) {
        return 'SINGLE_RECORD_WITH_TIMES';
    }
    return 'UNKNOWN';
}

/**
 * 验证内容类型是否有效
 * @param {string} contentType 内容类型
 * @returns {boolean} 是否有效
 */
function isValidContentType(contentType) {
    return Object.values(CONTENT_TYPES).includes(contentType);
}

// 新增：计算连续学习天数的函数
function calculateStreakStats(studyDates, todayDateStr) {
    if (!studyDates || studyDates.length === 0) {
        return {
            current_streak: 1,
            longest_streak: 1,
            last_study_date: todayDateStr
        };
    }

    // 按日期排序
    const sortedDates = [...studyDates].sort();
    const today = new Date(todayDateStr);

    let currentStreak = 1;
    let longestStreak = 1;
    let tempStreak = 1;

    // 计算最长连续天数
    for (let i = 1; i < sortedDates.length; i++) {
        const prevDate = new Date(sortedDates[i - 1]);
        const currDate = new Date(sortedDates[i]);
        const diffDays = (currDate - prevDate) / (1000 * 60 * 60 * 24);

        if (diffDays === 1) {
            tempStreak++;
        } else {
            longestStreak = Math.max(longestStreak, tempStreak);
            tempStreak = 1;
        }
    }
    longestStreak = Math.max(longestStreak, tempStreak);

    // 计算当前连续天数（从最后学习日期开始往前计算）
    const lastStudyDate = new Date(sortedDates[sortedDates.length - 1]);
    const daysSinceLastStudy = (today - lastStudyDate) / (1000 * 60 * 60 * 24);

    if (daysSinceLastStudy <= 1) { // 今天或昨天学习过
        // 从最后一天往前计算连续天数
        currentStreak = 1;
        for (let i = sortedDates.length - 2; i >= 0; i--) {
            const currDate = new Date(sortedDates[i + 1]);
            const prevDate = new Date(sortedDates[i]);
            const diffDays = (currDate - prevDate) / (1000 * 60 * 60 * 24);

            if (diffDays === 1) {
                currentStreak++;
            } else {
                break;
            }
        }
    } else {
        currentStreak = 0; // 超过1天没学习，连续天数归零
    }

    return {
        current_streak: currentStreak,
        longest_streak: longestStreak,
        last_study_date: todayDateStr
    };
}


/**
 * 更新用户学习时长统计
 * @param {string} openid 用户openid
 * @param {string} planId 计划ID
 * @param {number} duration 学习时长（秒）
 * @returns {boolean} 更新是否成功
 */
async function updateUserStudyTimeStats(openid, planId, duration) {
    // 如果没有有效的时长数据，直接返回成功
    if (!duration || typeof duration !== 'number' || duration <= 0) {
        console.log(`学习时长无效或为0，跳过统计更新: ${duration}`);
        return true;
    }

    try {
        const userProfileCollection = db.collection('duo_abc_user_profiles');
        const userProfileQuery = userProfileCollection.where({
            open_id: openid,
            learning_plan_id: planId
        });

        const userProfileGetRes = await userProfileQuery.get();

        if (userProfileGetRes.data && userProfileGetRes.data.length > 0) {
            const userProfile = userProfileGetRes.data[0];
            const userProfileDocId = userProfile._id;

            const updateData = {
                'progress.last_study_time': new Date(),
                'statistics.total_study_time': _.inc(duration),
                'updated_at': new Date()
            };

            await userProfileCollection.doc(userProfileDocId).update({
                data: updateData
            });

            console.log(`用户学习时长统计已更新: openid=${openid}, planId=${planId}, duration=${duration}秒`);
            return true;
        } else {
            console.warn(`未找到用户档案，无法更新学习时长统计: openid=${openid}, planId=${planId}`);
            return false;
        }
    } catch (error) {
        console.error(`更新用户学习时长统计时发生错误: openid=${openid}, planId=${planId}, duration=${duration}`, error);
        // 不抛出错误，避免阻塞主记录保存流程
        return false;
    }
}

async function updateUserProfileProgressAndStats(openid, planId, dayCompleted, duration, phonicsCount, wordsCount, storiesCount) {
    try {
        const userProfileCollection = db.collection('duo_abc_user_profiles');
        const userProfileQuery = userProfileCollection.where({
            open_id: openid,
            learning_plan_id: planId
        });

        const userProfileGetRes = await userProfileQuery.get();

        if (userProfileGetRes.data && userProfileGetRes.data.length > 0) {
            const userProfile = userProfileGetRes.data[0];
            const userProfileDocId = userProfile._id;

            // 获取今天的日期字符串
            const today = new Date();
            const todayDateStr = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;

            // 获取现有的学习日期记录
            const existingStudyDates = userProfile.progress?.study_dates || [];

            // 如果今天还没有学习记录，添加今天的日期
            const updatedStudyDates = existingStudyDates.includes(todayDateStr)
                ? existingStudyDates
                : [...existingStudyDates, todayDateStr];

            // 计算连续学习统计
            const streakStats = calculateStreakStats(updatedStudyDates, todayDateStr);

            const updateData = {
                'progress.last_study_time': new Date(),
                'progress.completed_days': _.addToSet(dayCompleted), // 原子操作，向数组添加元素，如果不存在
                'progress.current_day': dayCompleted + 1, // 假设总是顺序完成
                'progress.study_dates': updatedStudyDates, // 新增：学习日期记录
                'progress.streak_stats': streakStats,      // 新增：连续学习统计
                'statistics.total_study_time': _.inc(duration || 0),
                'statistics.completed_phonics': _.inc(phonicsCount || 0),
                'statistics.mastered_words': _.inc(wordsCount || 0),
                'statistics.completed_stories': _.inc(storiesCount || 0),
                'updated_at': new Date()
            };

            // 如果用户的 current_day 已经是 dayCompleted + 1 或更大，则不应将其减小
            // current_day 的更新应该更严谨，例如:
            // let nextDay = dayCompleted + 1;
            // if (userProfile.progress && userProfile.progress.current_day && userProfile.progress.current_day > nextDay) {
            //     nextDay = userProfile.progress.current_day;
            // }
            // updateData['progress.current_day'] = nextDay;
            // 或者更简单：只在 dayCompleted >= userProfile.progress.current_day 时才更新 current_day
            if (userProfile.progress && typeof userProfile.progress.current_day === 'number') {
                if (dayCompleted >= userProfile.progress.current_day) {
                    updateData['progress.current_day'] = dayCompleted + 1;
                } else {
                    // 如果完成的是过去的一天，不改变 current_day 指针
                    delete updateData['progress.current_day'];
                }
            }


            await userProfileCollection.doc(userProfileDocId).update({
                data: updateData
            });
            console.log(`User profile progress and stats updated for openid: ${openid}, planId: ${planId}, completed day: ${dayCompleted}`);
        } else {
            console.warn(`User profile not found for openid: ${openid}, planId: ${planId}. Cannot update progress.`);
        }
    } catch (error) {
        console.error(`Error updating user profile (openid: ${openid}, planId: ${planId}, day: ${dayCompleted}):`, error);
        // 此处不应向上抛出错误阻塞主记录的保存，仅记录日志
    }
}


exports.main = async (event, context) => {
    const wxContext = cloud.getWXContext();
    const openid = wxContext.FROM_OPENID || wxContext.OPENID

    const {
        contentType,
        contentId,    // 对于 quiz, 这是测验实例ID
        learningType,
        duration,
        dayCompleted,       // 完成的是第几天
        phonicsLearnedCount,
        wordsLearnedCount,
        storiesReadCount,
        planId,
        planItemId,
        score,
        correctCount,
        totalCount,
        answers,       // 用户答案对象 {atomic_q_id: value}，对应设计方案中的 userAnswers
        questionsInThisAttempt, // 本次测验包含的原子题目ID列表 [atomic_q_id1, ...]
        quizTitle
    } = event;

    // 基础参数验证
    if (!contentType || !contentId) {
        return {
            code: -1,
            message: '参数不完整 (contentType, contentId 必须)'
        };
    }

    // 验证内容类型是否有效
    if (!isValidContentType(contentType)) {
        return {
            code: -1,
            message: `不支持的内容类型: ${contentType}`
        };
    }

    // 获取保存策略
    const saveStrategy = getSaveStrategy(contentType);
    if (saveStrategy === 'UNKNOWN') {
        return {
            code: -1,
            message: `未知的保存策略，内容类型: ${contentType}`
        };
    }

    // 针对不同内容类型的参数验证
    if (contentType === CONTENT_TYPES.QUIZ) {
        if (typeof score !== 'number' || typeof correctCount !== 'number' || typeof totalCount !== 'number') {
            return {
                code: -1,
                message: '测验记录必须包含有效的 score, correctCount, totalCount'
            };
        }
        if (!answers || typeof answers !== 'object' || Object.keys(answers).length === 0) {
            console.warn('测验记录的 answers (userAnswers) 字段缺失或无效。');
        }
        if (!questionsInThisAttempt || !Array.isArray(questionsInThisAttempt) || questionsInThisAttempt.length === 0) {
            console.warn('测验记录的 questionsInThisAttempt 字段缺失或无效。');
        }
    }

    // 对于需要计划和天数信息的类型进行验证
    const needsPlanInfo = [
        CONTENT_TYPES.LEARN,
        CONTENT_TYPES.QUIZ,
        CONTENT_TYPES.PRACTICE_PRONUNCIATION_WORD,
        CONTENT_TYPES.PRACTICE_PRONUNCIATION_STORY,
        CONTENT_TYPES.REVIEW_PRONUNCIATION_WORD,
        CONTENT_TYPES.REVIEW_KNOWN_WORD
    ];

    if (needsPlanInfo.includes(contentType)) {
        if (!planId || typeof dayCompleted !== 'number') {
            return {
                code: -2,
                message: `${contentType} 类型记录必须包含 planId 和 dayCompleted 参数`
            };
        }
    }

    // 检查是否已存在记录（根据保存策略）
    let existingRecord = null;
    if (saveStrategy === 'ONCE_ONLY' || saveStrategy === 'SINGLE_RECORD_WITH_TIMES') {
        existingRecord = await checkExistingRecord(openid, contentType, contentId, planId, dayCompleted);

        if (existingRecord) {
            if (saveStrategy === 'ONCE_ONLY') {
                // 对于只能保存一次的类型，返回已存在信息
                return {
                    code: 1, // 使用正数表示已存在但不是错误
                    message: '该学习记录已存在，无需重复保存',
                    data: {
                        _id: existingRecord._id,
                        existed: true
                    }
                };
            } else if (saveStrategy === 'SINGLE_RECORD_WITH_TIMES') {
                // 对于需要更新次数的类型，更新现有记录
                const updateSuccess = await updateRecordTimes(existingRecord._id, {duration}, openid, planId);
                if (updateSuccess) {
                    return {
                        code: 0,
                        message: '学习记录完成次数已更新',
                        data: {
                            _id: existingRecord._id,
                            updated: true
                        }
                    };
                } else {
                    return {
                        code: -1,
                        message: '更新学习记录失败'
                    };
                }
            }
        }
    }

    // 构建记录数据
    const now = new Date();
    const recordData = {
        _openid: openid,
        contentType,
        contentId,
        learningType: learningType || LEARNING_TYPE_MAP[contentType] || LEARNING_TYPE.LEARN,
        createdAt: now,
        updatedAt: now,
        completed: true
    };

    // 添加计划相关信息
    if (planId) recordData.planId = planId;
    if (planItemId) recordData.planItemId = planItemId;
    if (typeof dayCompleted === 'number') recordData.dayCompleted = dayCompleted;

    // 根据内容类型添加特定字段
    if (contentType === CONTENT_TYPES.QUIZ) {
        recordData.score = score;
        recordData.correctCount = correctCount;
        recordData.totalCount = totalCount;
        recordData.quizTitle = quizTitle || '未命名测验';
        if (answers) {
            recordData.userAnswers = answers;
        }
        if (questionsInThisAttempt) {
            recordData.questionsInThisAttempt = questionsInThisAttempt;
        }
        if (typeof duration === 'number' && duration >= 0) {
            recordData.duration = duration;
        }
    } else {
        // 非测验类型的通用字段
        recordData.duration = duration || 0;

        // 为新增的记录类型初始化 times 和 totalDuration 字段
        if (saveStrategy === 'SINGLE_RECORD_WITH_TIMES') {
            recordData.times = 1; // 初始完成次数为1
            recordData.totalDuration = duration || 0; // 总时长
            recordData.lastCompletedAt = now; // 最后完成时间
        }

        // 学习类型的特殊字段
        if (contentType === CONTENT_TYPES.LEARN) {
            recordData.phonicsLearnedCount = phonicsLearnedCount;
            recordData.wordsLearnedCount = wordsLearnedCount;
            recordData.storiesReadCount = storiesReadCount;
        }
    }

    try {
        console.log(`准备保存 ${contentType} 类型的学习记录数据:`, JSON.stringify(recordData));

        // 保存记录到数据库
        const recordRes = await db.collection('duo_abc_learning_records').add({
            data: recordData
        });

        console.log(`${contentType} 记录保存成功，ID:`, recordRes._id);

        // 更新用户统计信息
        if (recordRes._id) {
            // 对于learn类型，需要更新完整的进度统计（包括天数、拼读、单词、故事等）
            if (contentType === CONTENT_TYPES.LEARN) {
                await updateUserProfileProgressAndStats(
                    openid,
                    planId,
                    dayCompleted,
                    duration,
                    phonicsLearnedCount,
                    wordsLearnedCount,
                    storiesReadCount
                );
            } else {
                // 对于其他所有类型，只更新学习时长统计
                // 需要有planId才能更新统计（因为统计是按计划维度的）
                if (planId && recordData.duration) {
                    await updateUserStudyTimeStats(openid, planId, recordData.duration);
                }
            }
        }

        return {
            code: 0,
            message: '记录保存成功',
            data: {
                _id: recordRes._id,
                contentType: contentType,
                saveStrategy: saveStrategy
            }
        };
    } catch (err) {
        console.error(`保存 ${contentType} 记录到数据库失败:`, err);
        console.error('失败时的数据:', JSON.stringify(recordData));
        return {
            code: -1,
            message: '数据库操作失败: ' + err.message,
            error: err
        };
    }
};
