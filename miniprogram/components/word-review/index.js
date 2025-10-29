// components/word-review/index.js
Component({

  /**
   * 组件的属性列表
   */
  properties: {
    wordList: {
      type: Array,
      value: []
    },
    currentIndex: {
      type: Number,
      value: 0
    },
    totalWords: {
      type: Number,
      value: 0,
      observer: function(newVal) {
        if (this.properties.wordList && newVal !== this.properties.wordList.length) {
          this.setData({ totalWords: this.properties.wordList.length });
        }
      }
    },
    isWordListLoading: {
        type: Boolean,
        value: false,
    }
  },

  /**
   * 组件的初始数据
   */
  data: {
    currentWord: {},
  },

  /**
   * 数据监听器
   */
  observers: {
    'wordList, currentIndex': function(wordList, currentIndex) {
      if (wordList && wordList.length > 0 && currentIndex >= 0 && currentIndex < wordList.length) {
        this.setData({
          currentWord: wordList[currentIndex],
          totalWords: wordList.length
        });
      } else {
        this.setData({ 
          currentWord: {},
          totalWords: 0
        });
      }
    }
  },

  /**
   * 组件的方法列表
   */
  methods: {
    onWordMark(e) {
    },

    onAudioPlay(e) {
      this.triggerEvent('audioplay', e.detail);
    },

    markAsKnown() {
      if (!this.data.currentWord || !this.data.currentWord.word) return;
      this.triggerEvent('mark', {
        known: true,
        index: this.properties.currentIndex
      });
    },
    
    markAsUnknown() {
      if (!this.data.currentWord || !this.data.currentWord.word) return;
      this.triggerEvent('mark', {
        known: false,
        index: this.properties.currentIndex
      });
    },

    onChangeTask() {
      this.triggerEvent('requestchangetask');
    }
  }
})