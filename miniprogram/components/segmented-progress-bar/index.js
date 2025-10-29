Component({
  properties: {
    // 当前模块 (0: 拼读规则, 1: 单词学习, 2: 故事阅读)
    currentTab: {
      type: Number,
      value: 0
    },
    // 当前拼读规则索引
    currentRuleIndex: {
      type: Number,
      value: 0
    },
    // 拼读规则总数
    phonicsRulesLength: {
      type: Number,
      value: 0
    },
    // 当前单词索引
    currentWordIndex: {
      type: Number,
      value: 0
    },
    // 单词总数
    vocabularyWordsLength: {
      type: Number,
      value: 0
    },
    // 当前故事索引
    currentStoryIndex: {
      type: Number,
      value: 0
    },
    // 故事总数
    storiesLength: {
      type: Number,
      value: 0
    }
  },
  
  data: {
    phonicsWidth: 0,
    phonicsFill: 0,
    vocabularyWidth: 0,
    vocabularyFill: 0,
    storyWidth: 0,
    storyFill: 0
  },
  
  observers: {
    'phonicsRulesLength, vocabularyWordsLength, storiesLength, currentTab, currentRuleIndex, currentWordIndex, currentStoryIndex': function() {
      this.calculateSegments();
    }
  },
  
  methods: {
    calculateSegments() {
      const { 
        phonicsRulesLength, 
        vocabularyWordsLength, 
        storiesLength, 
        currentTab, 
        currentRuleIndex, 
        currentWordIndex, 
        currentStoryIndex 
      } = this.properties;
      
      const total = phonicsRulesLength + vocabularyWordsLength + storiesLength;
      
      // 计算每个段落的宽度百分比
      const phonicsWidth = (phonicsRulesLength / total) * 100;
      const vocabularyWidth = (vocabularyWordsLength / total) * 100;
      const storyWidth = (storiesLength / total) * 100;
      
      // 计算每个段落的填充百分比
      let phonicsFill = 0;
      let vocabularyFill = 0;
      let storyFill = 0;
      
      if (currentTab === 0) {
        phonicsFill = ((currentRuleIndex + 1) / phonicsRulesLength) * 100;
      } else {
        phonicsFill = 100; // 已完成拼读规则
      }
      
      if (currentTab === 1) {
        vocabularyFill = ((currentWordIndex + 1) / vocabularyWordsLength) * 100;
      } else if (currentTab > 1) {
        vocabularyFill = 100; // 已完成单词学习
      }
      
      if (currentTab === 2) {
        storyFill = ((currentStoryIndex + 1) / storiesLength) * 100;
      }
      
      this.setData({
        phonicsWidth,
        phonicsFill,
        vocabularyWidth,
        vocabularyFill,
        storyWidth,
        storyFill
      });
    }
  }
});