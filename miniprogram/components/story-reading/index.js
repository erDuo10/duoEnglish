// components/story-reading/index.js
Component({

  /**
   * 组件的属性列表
   */
  properties: {
    stories: {
      type: Array,
      value: [],
      observer: function(newVal) {
        console.log('stories changed in story-reading:', newVal);
      }
    },
    currentIndex: {
      type: Number,
      value: 0,
      observer: function(newVal) {
        console.log('currentIndex changed in story-reading:', newVal);
      }
    },
    vocabularyWords: {
      type: Array,
      value: [],
      observer: function(newVal) {
        console.log('vocabulary words changed in story-reading:', newVal);
        if (this.data.currentStory && Object.keys(this.data.currentStory).length > 0) {
           this.processAndUpdateVocabularyMap(newVal);
        }
      }
    }
  },

  /**
   * 组件的初始数据
   */
  data: {
    currentStory: {},
    parsedChineseContent: [],
    parsedEnglishContent: [],
    vocabularyMap: {},
    isLoadingCover: true,
    coverImageUrl: '',
    showSimpleChinese: false
  },

  lifetimes: {
    attached() {
      console.log('story-reading component attached');
    }
  },

  /**
   * 数据监听器
   */
  observers: {
    'currentIndex, stories': function(currentIndex, stories) {
      console.log('story-reading observer for [currentIndex, stories] triggered:', { currentIndex, storiesLength: stories.length });
      
      if (stories && stories.length > 0 && currentIndex >= 0 && currentIndex < stories.length) {
        const storyDataItemFromProps = { ...stories[currentIndex] }; 
        
        console.log('[StoryReading_Debug] Received storyDataItemFromProps:', JSON.parse(JSON.stringify(storyDataItemFromProps)));
        console.log('[StoryReading_Debug] storyDataItemFromProps.coverImageUrl directly from prop:', storyDataItemFromProps.coverImageUrl);
        
        // Set non-image related parts of currentStory and other text content
        this.setData({
          currentStory: storyDataItemFromProps,
          parsedEnglishContent: this.parseEnglishContent(storyDataItemFromProps.content),
          parsedChineseContent: this.parseChineseContent(storyDataItemFromProps.chinese_content),
          isLoadingCover: true
        });

        // Handle coverImageUrl separately for the WXML binding
        if (storyDataItemFromProps.coverImageUrl && typeof storyDataItemFromProps.coverImageUrl === 'string' && storyDataItemFromProps.coverImageUrl.startsWith('http')) {
            console.log('[StoryReading] Using parent-provided valid coverImageUrl for top-level data.coverImageUrl:', storyDataItemFromProps.coverImageUrl);
            this.setData({
                coverImageUrl: storyDataItemFromProps.coverImageUrl,
                isLoadingCover: false
            });
        } else if (storyDataItemFromProps.cover_image_cloud) { 
            console.warn(`[StoryReading] coverImageUrl from parent is invalid or missing ('${storyDataItemFromProps.coverImageUrl}'). Attempting fallback fetch for: ${storyDataItemFromProps.cover_image_cloud}`);
            // isLoadingCover is already true
            this.getCloudFileURL(storyDataItemFromProps.cover_image_cloud)
                .then(tempFileURL => {
                    console.log('[StoryReading] Fallback fetch Succeeded. New tempFileURL:', tempFileURL);
                    this.setData({ 
                        coverImageUrl: tempFileURL,
                        isLoadingCover: false 
                    });
                })
                .catch(error => {
                    console.error('[StoryReading] Fallback fetch Failed:', error);
                    this.setData({ 
                        coverImageUrl: '/images/default-story-cover.png',
                        isLoadingCover: false 
                    });
                });
        } else { 
            console.log('[StoryReading] No valid coverImageUrl and no cover_image_cloud. Using default image.');
            this.setData({
                coverImageUrl: '/images/default-story-cover.png',
                isLoadingCover: false
            });
        }

        this.processAndUpdateVocabularyMap(this.properties.vocabularyWords);

      } else {
        // Clear data if no valid story
        this.setData({
          currentStory: {},
          coverImageUrl: '',
          isLoadingCover: false, 
          parsedEnglishContent: [],
          parsedChineseContent: [],
          vocabularyMap: {}
        });
      }
    }
  },

  /**
   * 组件的方法列表
   */
  methods: {
    processAndUpdateVocabularyMap(vocabularyWordsArray) {
      console.log('[StoryReading] processAndUpdateVocabularyMap called with (length):', vocabularyWordsArray ? vocabularyWordsArray.length : 0);
      if (!vocabularyWordsArray || vocabularyWordsArray.length === 0) {
        this.setData({ vocabularyMap: {} });
        return;
      }
      const newVocabularyMap = {};
      vocabularyWordsArray.forEach(word => {
        const wordKey = word.word.toLowerCase();
        let finalImageUrl = '/images/default-word.png';
        let imageStillLoading = false;

        if (word.imageUrl && typeof word.imageUrl === 'string' && word.imageUrl.startsWith('http')) {
            finalImageUrl = word.imageUrl;
        } else if (word.image_url_cloud) {
            imageStillLoading = true; 
            console.warn(`[StoryReading_Vocab] imageUrl for "${word.word}" invalid or missing ('${word.imageUrl}'). Attempting fallback for: ${word.image_url_cloud}`);
            this.getCloudFileURL(word.image_url_cloud)
                .then(tempFileURL => {
                    this.setData({
                        [`vocabularyMap.${wordKey}.imageUrl`]: tempFileURL,
                        [`vocabularyMap.${wordKey}.isImageLoading`]: false,
                    });
                })
                .catch(err => {
                    console.error(`[StoryReading_Vocab] Fallback image load failed for ${wordKey}:`, err);
                    this.setData({
                        [`vocabularyMap.${wordKey}.imageUrl`]: '/images/default-word.png',
                        [`vocabularyMap.${wordKey}.isImageLoading`]: false,
                    });
                });
        }

        newVocabularyMap[wordKey] = {
          word: word.word,
          meaning: word.meaning,
          phonetic: word.phonetic,
          imageUrl: finalImageUrl,
          audioUrl: word.audioUrl,
          isImageLoading: imageStillLoading,
        };
      });
      this.setData({ vocabularyMap: newVocabularyMap }, () => {
        console.log('[StoryReading] vocabulary map updated (keys):', Object.keys(this.data.vocabularyMap).join(', '));
      });
    },

    /**
     * 切换中文显示模式
     */
    toggleChineseDisplayMode() {
      this.setData({
        showSimpleChinese: !this.data.showSimpleChinese
      });
    },

    /**
     * 解析格式化的英文内容
     * 将 "Text [word] text." 格式的内容转换为组件可用的格式
     */
    parseEnglishContent(englishContent) {
      if (!englishContent) return [];
      
      const segments = [];
      let currentIndex = 0;
      const wordRegex = /\[([^\]]+)\]/g;
      let match;
      
      while ((match = wordRegex.exec(englishContent)) !== null) {
        if (match.index > currentIndex) {
          segments.push({
            type: 'text',
            content: englishContent.substring(currentIndex, match.index)
          });
        }
        segments.push({
          type: 'highlighted_word',
          word: match[1]
        });
        currentIndex = match.index + match[0].length;
      }
      if (currentIndex < englishContent.length) {
        segments.push({
          type: 'text',
          content: englishContent.substring(currentIndex)
        });
      }
      return segments;
    },

    /**
     * 解析格式化的中文内容
     * 将 "这是一个[cat]和[dog]的故事。" 格式的内容转换为组件可用的格式
     */
    parseChineseContent(chineseContent) {
      console.log('parsing chinese content:', chineseContent);
      if (!chineseContent) return [];
      
      const paragraphs = chineseContent.split('。').filter(p => p.trim().length > 0);
      const parsed = paragraphs.map(paragraph => this.parseChineseParagraph(paragraph + '。'));
      console.log('parsed result:', parsed);
      return parsed;
    },
    
    /**
     * 解析单个中文段落，提取单词标记
     */
    parseChineseParagraph(paragraph) {
      const segments = [];
      let currentIndex = 0;
      const wordRegex = /\[([^\]]+)\]/g;
      let match;
      
      while ((match = wordRegex.exec(paragraph)) !== null) {
        if (match.index > currentIndex) {
          segments.push({
            type: 'text',
            content: paragraph.substring(currentIndex, match.index)
          });
        }
        const word = match[1].toLowerCase();
        segments.push({
          type: 'word',
          word: word
        });
        currentIndex = match.index + match[0].length;
      }
      if (currentIndex < paragraph.length) {
        segments.push({
          type: 'text',
          content: paragraph.substring(currentIndex)
        });
      }
      return segments;
    },
    
    /**
     * 在故事的词汇表中查找单词信息
     */
    findWordInfo(word) {
      const vocabulary = this.data.currentStory.vocabulary || [];
      return vocabulary.find(item => item.word.toLowerCase() === word.toLowerCase());
    },

    /**
     * 播放单词发音
     */
    playWordPronunciation(e) {
      const word = e.currentTarget.dataset.word;
      const wordInfo = this.findWordInfo(word);
      
      if (wordInfo && wordInfo.audioUrl) {
        this.playAudio(wordInfo.audioUrl, word);
      } else {
        // 找不到音频时显示提示
        wx.showToast({
          title: `播放 ${word} 发音`,
          icon: 'none'
        });
      }
      
      // 触发自定义事件，通知父组件
      this.triggerEvent('wordplay', { word });
    },

    /**
     * 播放词汇表中的单词音频
     */
    playWordAudio(e) {
      const word = e.currentTarget.dataset.word.toLowerCase();
      const wordInfo = this.data.vocabularyMap[word];
      
      console.log('wordInfo.audioUrl for', word, ':', wordInfo ? wordInfo.audioUrl : 'not found');

      if (wordInfo && wordInfo.audioUrl) {
        this.triggerEvent('audioplay', { audioUrl: wordInfo.audioUrl });
      } else {
        wx.showToast({
          title: '暂无音频',
          icon: 'none'
        });
      }
    },

    /**
     * 播放拼读规则音频
     */
    playPhonicsAudio(e) {
      const index = e.currentTarget.dataset.index;
      const phonicsRule = this.data.currentStory.relatedPhonics[index];
      
      if (phonicsRule && phonicsRule.audioUrl) {
        this.playAudio(phonicsRule.audioUrl, phonicsRule.letter);
      } else {
        wx.showToast({
          title: `播放 ${phonicsRule.letter} 发音`,
          icon: 'none'
        });
      }
    },

    /**
     * 通用音频播放函数
     */
    playAudio(audioUrl, title) {
      if (!audioUrl) {
        wx.showToast({
          title: `无法播放 ${title || ''} 的音频`,
          icon: 'none'
        });
        return;
      }

      const innerAudioContext = wx.createInnerAudioContext();
      innerAudioContext.src = audioUrl;
      innerAudioContext.onError((err) => {
        console.error('播放音频错误:', err);
        wx.showToast({
          title: '播放音频失败',
          icon: 'none'
        });
      });
      innerAudioContext.play();
    },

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
     * 完成故事学习
     */
    completeStory() {
      // 触发自定义事件，通知父组件
      this.triggerEvent('complete', { index: this.properties.currentIndex });
    },

    // 播放故事音频
    playStoryAudio() {
      const audioUrl = this.data.currentStory.audioUrl;
      if (audioUrl) {
        this.triggerEvent('audioplay', { audioUrl });
      } else {
        wx.showToast({
          title: '暂无音频',
          icon: 'none'
        });
      }
    },

    // 获取云文件临时路径
    getCloudFileURL(cloudPath) {
      console.log('[StoryReading] getCloudFileURL called with:', cloudPath);
      
      if (!cloudPath || typeof cloudPath !== 'string') {
        console.warn('[StoryReading] invalid cloud path:', cloudPath);
        return Promise.reject('无效的云文件路径');
      }
      if (!cloudPath.startsWith('cloud://')) {
        console.log('[StoryReading] Path is not a cloud path, returning as is:', cloudPath);
        return Promise.resolve(cloudPath);
      }

      const cloudInstance = getApp().globalData?.cloud;
      const getTempFileURLPromise = cloudInstance 
          ? cloudInstance.getTempFileURL({ fileList: [cloudPath] })
          : wx.cloud.getTempFileURL({ fileList: [cloudPath] });

      return getTempFileURLPromise
        .then(res => {
          if (res.fileList && res.fileList[0] && res.fileList[0].tempFileURL) {
            console.log('[StoryReading] Temp URL success:', res.fileList[0].tempFileURL);
            return res.fileList[0].tempFileURL;
          } else {
            console.warn('[StoryReading] Temp URL response invalid or error:', res.fileList[0]?.errMsg, res);
            return Promise.reject(res.fileList[0]?.errMsg || '获取临时链接失败 (结构异常)');
          }
        })
        .catch(err => {
          console.error('[StoryReading] getTempFileURL API call failed:', err);
          return Promise.reject(err);
        });
    },

    handleImageError(e) {
      console.warn('[StoryReading] 故事封面图片加载失败. Event:', e, 'Current src:', e.currentTarget.dataset.src || this.data.coverImageUrl);
      if (this.data.coverImageUrl && !this.data.coverImageUrl.endsWith('/images/default-story-cover.png')) {
          this.setData({
            coverImageUrl: '/images/default-story-cover.png',
            isLoadingCover: false
          });
      } else if (!this.data.coverImageUrl) {
           this.setData({
            coverImageUrl: '/images/default-story-cover.png',
            isLoadingCover: false
          });
      }
    },

    handleWordImageError(e) {
      const word = e.currentTarget.dataset.word;
      console.warn(`[StoryReading] 单词 ${word} 图片加载失败. Event:`, e, 'Current src:', e.currentTarget.dataset.src);
      
      const wordKey = word.toLowerCase();
      if (this.data.vocabularyMap[wordKey] && 
          this.data.vocabularyMap[wordKey].imageUrl && 
          !this.data.vocabularyMap[wordKey].imageUrl.endsWith('/images/default-word.png')) {
        this.setData({
          [`vocabularyMap.${wordKey}.imageUrl`]: '/images/default-word.png',
          [`vocabularyMap.${wordKey}.isImageLoading`]: false
        });
      } else if (this.data.vocabularyMap[wordKey] && !this.data.vocabularyMap[wordKey].imageUrl) {
           this.setData({
              [`vocabularyMap.${wordKey}.imageUrl`]: '/images/default-word.png',
              [`vocabularyMap.${wordKey}.isImageLoading`]: false
           });
      }
    }
  }
})