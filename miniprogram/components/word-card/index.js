// components/word-card/index.js
const TYPE_COLORS = { // 与 phonics-learning 组件保持一致
  consonants: '#3a86ff', // 蓝色
  vowels: '#ff006e'    // 粉色
};

Component({
  /**
   * 组件的属性列表
   */
  properties: {
    word: {
      type: String,
      value: ''
    },
    meaning: {
      type: String,
      value: ''
    },
    phonetic: {
      type: String,
      value: ''
    },
    exampleSentence: {
      type: String,
      value: ''
    },
    imageUrl: {
      type: String,
      value: '',
      observer: function(newVal) {
        if (newVal && newVal.startsWith('cloud://')) {
          this.convertCloudUrl(newVal);
        } else if (newVal && !newVal.startsWith('http')) { // Handle relative paths or default
          // Assuming it might be a local default path if not cloud and not http
        }
      }
    },
    audioUrl: {
      type: String,
      value: ''
    },
    exampleAudioUrl: {
      type: String,
      value: ''
    },
    tags: {
      type: Array,
      value: []
    },
    difficulty: {
      type: Number,
      value: 1
    },
    showDetails: {
      type: Boolean,
      value: true
    },
    phonicsHighlightParts: { // 新增：拼读高亮部分定义
      type: Array,
      value: []
    },
    phonicsRuleType: { // 新增：拼读规则类型 (consonants/vowels)
      type: String,
      value: ''
    }
  },

  /**
   * 组件的初始数据
   */
  data: {
    isWordPlaying: false,
    isExamplePlaying: false,
    processedWordSegments: [],
    processedPhoneticSegments: [],
    processedExampleSentenceSegments: [],
    displayImageUrl: '' // 用于实际显示的图片URL
  },

  observers: {
    'word, phonetic, exampleSentence, phonicsHighlightParts': function () {
      this._processHighlights();
    },
    'imageUrl': function(newVal) {
        if (newVal && newVal.startsWith('cloud://')) {
          this.convertCloudUrl(newVal);
        } else {
          this.setData({ displayImageUrl: newVal || '/images/words/default.png' });
        }
      }
  },

  /**
   * 组件的生命周期
   */
  lifetimes: {
    attached() {
      // console.log('word-card attached imageUrl:', this.properties.imageUrl);
      // console.log('word-card attached phonicsHighlightParts:', this.properties.phonicsHighlightParts);
      // console.log('word-card attached phonicsRuleType:', this.properties.phonicsRuleType);
      this._processHighlights(); // 初始处理
       if (this.properties.imageUrl && this.properties.imageUrl.startsWith('cloud://')) {
        this.convertCloudUrl(this.properties.imageUrl);
      } else {
        this.setData({ displayImageUrl: this.properties.imageUrl || '/images/words/default.png' });
      }
    },
    detached() {
    }
  },

  /**
   * 组件的方法列表
   */
  methods: {
    _processHighlights() {
      this._processWordForHighlighting();
      this._processPhoneticForHighlighting();
      this._processExampleSentenceForHighlighting();
    },

    _processWordForHighlighting() {
      const word = this.properties.word;
      const highlightParts = this.properties.phonicsHighlightParts;
      if (!word) {
        this.setData({ processedWordSegments: [] });
        return;
      }
      if (!highlightParts || highlightParts.length === 0) {
        this.setData({ processedWordSegments: [{ text: word, highlight: false }] });
        return;
      }

      let segments = [];
      let allHighlightPositions = new Set();
      highlightParts.forEach(part => {
        if (part.positions && Array.isArray(part.positions)) {
          part.positions.forEach(pos => allHighlightPositions.add(pos));
        }
      });

      let currentText = "";
      let currentHighlight = false;
      for (let i = 0; i < word.length; i++) {
        const shouldHighlight = allHighlightPositions.has(i);
        if (i === 0) {
          currentHighlight = shouldHighlight;
        }
        if (shouldHighlight !== currentHighlight) {
          if (currentText) {
            segments.push({ text: currentText, highlight: currentHighlight });
          }
          currentText = word[i];
          currentHighlight = shouldHighlight;
        } else {
          currentText += word[i];
        }
      }
      if (currentText) {
        segments.push({ text: currentText, highlight: currentHighlight });
      }
      this.setData({ processedWordSegments: segments.length > 0 ? segments : [{ text: word, highlight: false }] });
    },

    _processPhoneticForHighlighting() {
      const fullPhoneticString = this.properties.phonetic;
      const highlightParts = this.properties.phonicsHighlightParts;

      if (!fullPhoneticString) {
        this.setData({ processedPhoneticSegments: [] });
        return;
      }

      // 提取核心音标字符串 (去掉首尾斜杠)
      let corePhoneticString = fullPhoneticString;
      if (fullPhoneticString.length >= 2 && fullPhoneticString.startsWith('/') && fullPhoneticString.endsWith('/')) {
        corePhoneticString = fullPhoneticString.slice(1, -1);
      }
      
      // 如果没有高亮部分或高亮部分没有音标定义，则整体显示核心音标
      if (!highlightParts || highlightParts.length === 0 || !highlightParts[0] || !highlightParts[0].phonetic) {
        this.setData({ processedPhoneticSegments: [{ text: corePhoneticString, highlight: false }] });
        return;
      }

      const targetPhoneticFull = highlightParts[0].phonetic;
      let coreTargetPhonetic = targetPhoneticFull;
      // 提取核心目标音标 (去掉首尾斜杠)
      if (targetPhoneticFull && targetPhoneticFull.length >= 2 && targetPhoneticFull.startsWith('/') && targetPhoneticFull.endsWith('/')) {
        coreTargetPhonetic = targetPhoneticFull.slice(1, -1);
      }

      // 如果核心目标音标为空，则不进行高亮
      if (!coreTargetPhonetic) {
          this.setData({ processedPhoneticSegments: [{ text: corePhoneticString, highlight: false }] });
          return;
      }

      const segments = [];
      let lastIndex = 0;
      let matchIndex;

      // 在核心音标字符串中查找核心目标音标
      while ((matchIndex = corePhoneticString.indexOf(coreTargetPhonetic, lastIndex)) !== -1) {
        if (matchIndex > lastIndex) {
          segments.push({ text: corePhoneticString.substring(lastIndex, matchIndex), highlight: false });
        }
        segments.push({ text: coreTargetPhonetic, highlight: true });
        lastIndex = matchIndex + coreTargetPhonetic.length;
      }

      if (lastIndex < corePhoneticString.length) {
        segments.push({ text: corePhoneticString.substring(lastIndex), highlight: false });
      }
      
      this.setData({ 
        processedPhoneticSegments: segments.length > 0 ? segments : [{ text: corePhoneticString, highlight: false }] 
      });
    },

    _processExampleSentenceForHighlighting() {
      const sentence = this.properties.exampleSentence;
      const targetWord = this.properties.word;

      if (!sentence || !targetWord) {
        this.setData({ processedExampleSentenceSegments: [{ text: sentence || '', isWordHighlight: false }] });
        return;
      }

      const segments = [];
      // 使用正则表达式进行全词匹配，忽略大小写
      // \b 表示单词边界，确保匹配的是整个单词
      const regex = new RegExp(`\\b(${targetWord.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})\\b`, 'gi');
      let lastIndex = 0;
      let match;

      while ((match = regex.exec(sentence)) !== null) {
        // 添加匹配前的文本
        if (match.index > lastIndex) {
          segments.push({ text: sentence.substring(lastIndex, match.index), isWordHighlight: false });
        }
        // 添加高亮的单词
        segments.push({ text: match[0], isWordHighlight: true });
        lastIndex = regex.lastIndex;
      }

      // 添加最后一个匹配后的文本
      if (lastIndex < sentence.length) {
        segments.push({ text: sentence.substring(lastIndex), isWordHighlight: false });
      }
      
      this.setData({ 
        processedExampleSentenceSegments: segments.length > 0 ? segments : [{ text: sentence, isWordHighlight: false }] 
      });
    },

    /**
     * 处理单词音频播放
     */
    handleWordAudioPlay() {
      if (!this.properties.audioUrl) {
        wx.showToast({
          title: '暂无音频',
          icon: 'none'
        });
        return;
      }
      
      this.triggerEvent('audioplay', {
        audioUrl: this.properties.audioUrl,
        type: 'word'
      });
    },

    /**
     * 处理例句音频播放
     */
    handleExampleAudioPlay() {
      if (!this.properties.exampleAudioUrl) {
        wx.showToast({
          title: '暂无例句音频',
          icon: 'none'
        });
        return;
      }
      
      this.triggerEvent('audioplay', {
        audioUrl: this.properties.exampleAudioUrl,
        type: 'example'
      });
    },

    /**
     * 转换云存储图片链接
     */
    convertCloudUrl(cloudPath) {
      const app = getApp();
      if (app.globalData && app.globalData.cloudReady && app.globalData.cloud) {
        app.globalData.cloud.getTempFileURL({
          fileList: [cloudPath],
          success: res => {
            if (res.fileList && res.fileList[0] && res.fileList[0].tempFileURL) {
              this.setData({ displayImageUrl: res.fileList[0].tempFileURL });
            } else {
                 this.setData({ displayImageUrl: '/images/words/default.png' });
            }
          },
          fail: err => {
            console.error('获取图片临时链接失败 (word-card):', err);
            this.setData({ displayImageUrl: '/images/words/default.png' });
          }
        });
      } else {
         wx.cloud.getTempFileURL({
            fileList: [cloudPath]
          }).then(res => {
            if (res.fileList && res.fileList[0] && res.fileList[0].tempFileURL) {
              this.setData({ displayImageUrl: res.fileList[0].tempFileURL });
            } else {
              this.setData({ displayImageUrl: '/images/words/default.png' });
            }
          }).catch(err => {
            console.error('获取图片临时链接失败 (word-card, wx.cloud):', err);
            this.setData({ displayImageUrl: '/images/words/default.png' });
          });
      }
    },

    /**
     * 处理图片加载错误
     */
    handleImageError() {
      this.setData({ displayImageUrl: '/images/words/default.png' });
    }
  }
})