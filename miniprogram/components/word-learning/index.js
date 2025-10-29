// components/word-learning/index.js
Component({

  /**
   * 组件的属性列表
   */
  properties: {
    vocabularyWords: {
      type: Array,
      value: []
    },
    currentIndex: {
      type: Number,
      value: 0
    }
  },

  /**
   * 组件的初始数据
   */
  data: {
    currentWord: {}
  },

  /**
   * 数据监听器
   */
  observers: {
    'currentIndex, vocabularyWords': function(currentIndex, vocabularyWords) {
      if (vocabularyWords.length > 0 && currentIndex >= 0 && currentIndex < vocabularyWords.length) {
        let currentWord = vocabularyWords[currentIndex];

        // 从 phonics_rule_id 推断 phonicsRuleType
        if (currentWord.phonics_rule_id) {
          if (currentWord.phonics_rule_id.includes('vowel')) {
            currentWord.phonicsRuleType = 'vowels';
          } else if (currentWord.phonics_rule_id.includes('consonant')) {
            currentWord.phonicsRuleType = 'consonants';
          }
        }

        this.setData({
          currentWord: currentWord
        });

        console.log('currentWord with phonicsRuleType', this.data.currentWord);
      }
    }
  },

  /**
   * 组件的方法列表
   */
  methods: {
    /**
     * 前往下一步
     */
    goNext() {
      // 触发自定义事件，通知父组件
      this.triggerEvent('next');
    },

    /**
     * 返回上一步
     */
    goPrev() {
      // 触发自定义事件，通知父组件
      this.triggerEvent('prev');
    },

    /**
     * 处理单词标记事件
     * @param {Object} e 事件对象
     */
    onWordMark(e) {
      const known = e.currentTarget.dataset.known;
      // 触发自定义事件，通知父组件
      this.triggerEvent('mark', { 
        known: known, 
        index: this.properties.currentIndex 
      });
    },

    /**
     * 处理音频播放事件
     */
    onAudioPlay() {
      // 触发自定义事件，通知父组件
      this.triggerEvent('audioplay');
    },

    handleAudioPlay(e) {
      const { audioUrl, type } = e.detail;
      this.triggerEvent('audioplay', { audioUrl, type });
    }
  }
})