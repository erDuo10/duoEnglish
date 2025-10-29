// components/quiz-review/index.js
Component({

  /**
   * 组件的属性列表
   */
  properties: {
    questions: {
      type: Array,
      value: []
    },
    historyQuizzes: {
      type: Array,
      value: []
    },
    quizTitle: {
        type: String,
        value: ''
    },
    quizId: {
        type: String,
        value: null
    },
    isParentLoading: {
        type: Boolean,
        value: false
    },
    isQuizCompleted: {
        type: Boolean,
        value: false
    }
  },

  /**
   * 组件的初始数据
   */
  data: {
    answers: {},
    isSubmitting: false,
    isDetailMode: false,
    isQuizMode: false,
    isShowingResult: false,
    currentQuestionIndex: 0,
    quizResult: {
      score: 0,
      correctCount: 0,
      totalCount: 0,
      answerDetails: [],
      quizId: null,
      quizTitle: '',
      date: ''
    }
  },

  observers: {
    'questions, quizTitle': function(questions, quizTitle) {
      if (quizTitle && questions && questions.length > 0) {
        this.setData({
          isQuizMode: true,
          isDetailMode: false,
          isShowingResult: false,
          currentQuestionIndex: 0,
          answers: {},
          quizResult: {}
        });
      } else if (!quizTitle || !questions || questions.length === 0) {
        if (this.data.isQuizMode || this.data.isDetailMode) {
          this.backToList();
        }
      }
    },
    'isQuizCompleted': function(isCompleted) {
      // 当父页面标记测验完成时，如果当前有测验结果，确保显示结果页面
      if (isCompleted && this.data.isQuizMode && this.data.quizResult && this.data.quizResult.score !== undefined) {
        console.log("[QuizReview] 检测到测验已完成，显示结果页面");
        this.setData({
          isShowingResult: true
        });
      }
    }
  },

  /**
   * 组件方法列表
   */
  methods: {
    selectAnswer(e) {
      const { questionId, value } = e.currentTarget.dataset;
      
      if (this.data.isShowingResult) return;
      
      const answers = { ...this.data.answers };
      answers[questionId] = value;
      this.setData({ answers });
    },
    
    submitAnswer() {
      const { currentQuestionIndex } = this.data;
      const currentQuestions = this.properties.questions;
      
      if(!currentQuestions || currentQuestions.length <= currentQuestionIndex) return;
      const currentQuestion = currentQuestions[currentQuestionIndex];
      
      if (!this.data.answers[currentQuestion._id]) { 
        wx.showToast({ title: '请选择一个答案', icon: 'none' });
        return;
      }
      
      if (currentQuestionIndex === currentQuestions.length - 1) {
        this.submitQuiz();
      } else {
        this.setData({ currentQuestionIndex: currentQuestionIndex + 1 });
      }
    },
    
    prevQuestion() {
      if (this.data.currentQuestionIndex > 0) {
        this.setData({ currentQuestionIndex: this.data.currentQuestionIndex - 1 });
      }
    },
    
    submitQuiz() {
      const { answers } = this.data;
      const currentQuestions = this.properties.questions;
      const quizId = this.properties.quizId;
      const quizTitle = this.properties.quizTitle;
      
      const allAnswered = currentQuestions.every(q => answers[q._id] !== undefined);
      if (!allAnswered) {
         wx.showToast({ title: '有题目未回答', icon: 'none'});
         return;
      }
      
      if (this.data.isSubmitting) return; 
      this.setData({ isSubmitting: true });
      
      let correctCount = 0;
      const answerDetails = [];
      const optionsMap = {}; 
      
      currentQuestions.forEach(atomicQuestion => {
        if (atomicQuestion.options) {
            atomicQuestion.options.forEach(opt => {
                if (!optionsMap[atomicQuestion._id]) optionsMap[atomicQuestion._id] = {};
                optionsMap[atomicQuestion._id][opt.value] = opt.text;
            });
        }
        const userAnswerValue = answers[atomicQuestion._id];
        const isCorrect = userAnswerValue === atomicQuestion.correct_answer_value; 
        if (isCorrect) correctCount++;
        answerDetails.push({
          questionId: atomicQuestion._id, 
          question: atomicQuestion.question_stem, 
          question_word_template: atomicQuestion.question_word_template, 
          options: atomicQuestion.options, 
          userAnswer: optionsMap[atomicQuestion._id]?.[userAnswerValue] || userAnswerValue, 
          correctAnswer: optionsMap[atomicQuestion._id]?.[atomicQuestion.correct_answer_value] || atomicQuestion.correct_answer_value, 
          isCorrect,
          explanation: atomicQuestion.explanation 
        });
      });
      
      const score = currentQuestions.length > 0 ? Math.round((correctCount / currentQuestions.length) * 100) : 0;
      
      const resultToShow = {
        score,
        correctCount,
        totalCount: currentQuestions.length,
        answerDetails,
        quizId: quizId,
        quizTitle: quizTitle,
        date: new Date().toLocaleDateString()
      };
      
      this.setData({
        quizResult: resultToShow,
        isShowingResult: true, 
        isSubmitting: false
      });
      
      this.triggerEvent('submit', {
        answers: this.data.answers, 
        questionsInThisAttempt: currentQuestions.map(q => q._id), 
        score: score,
        correctCount: correctCount,
        totalCount: currentQuestions.length,
        quizId: quizId,
        quizTitle: quizTitle
      });
    },
    
    backToList() {
      this.setData({
        isQuizMode: false,
        isDetailMode: false,
        isShowingResult: false,
        currentQuestionIndex: 0,
        answers: {},
        quizResult: {},
      });
    },
    
    viewQuizResult(e) {
      const recordId = e.currentTarget.dataset.id;
      if (!recordId) {
         wx.showToast({ title: '记录ID无效', icon: 'none' });
         return;
      }
      this.triggerEvent('viewresult', { id: recordId });
      this.setData({
        isDetailMode: true,
        isQuizMode: false,
        isShowingResult: false,
        quizResult: { quizTitle: '加载历史详情中...' }
      });
    },
    
    setHistoryDetail(detail) {
        if (this.data.isDetailMode && detail) {
            this.setData({
                quizResult: detail
            });
        } else if (this.data.isDetailMode) {
             this.setData({ quizResult: { quizTitle: '加载历史详情失败' } });
        }
    },
    
    retakeQuiz() {
      if (this.properties.questions && this.properties.questions.length > 0) {
        this.setData({
          isShowingResult: false,
          currentQuestionIndex: 0,
          answers: {},
          quizResult: {}
        });
      } else {
        this.triggerEvent('requestchangetask');
      }
    },

    onChangeTask() {
      this.triggerEvent('requestchangetask');
    }
  }
})