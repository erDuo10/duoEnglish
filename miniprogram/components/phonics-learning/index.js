// components/phonics-learning/index.js
const TYPE_COLORS = {
  consonants: '#3a86ff',
  vowels: '#ff006e'
};

// 类型映射
const TYPE_MAP = {
  consonants: '辅音',
  vowels: '元音'
};

// 子类型映射（需要根据 duo_abc_phonics_rules.json 的实际 subtype 值进行调整）
const SUBTYPE_MAP = {
  'consonants_basic': '基础辅音',
  'consonants_digraph': '辅音组合', // 修改：'combinations' -> 'digraph'
  'consonants_blend': '辅音丛',   // 修改：'clusters' -> 'blend'
  'consonants_soft': '软辅音',     // 新增
  'consonants_silent': '不发音辅音', // 新增
  'vowels_short': '短元音',
  'vowels_long': '长元音',
  'vowels_vowel_team': '元音组队', // 修改：'combinations' -> 'vowel_team'
  'vowels_diphthong': '双元音',    // 新增
  'vowels_r_controlled': 'R控制元音', // 修改：'special_r_controlled' -> 'vowels_r_controlled'
  'vowels_schwa': 'Schwa音 /ə/', // 新增
};

Component({

  /**
   * 组件的属性列表
   */
  properties: {
    phonicsRules: {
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
    currentRule: {},
    typeColors: TYPE_COLORS,
    typeMap: TYPE_MAP,
    subtypeMap: SUBTYPE_MAP,
    processedMainWord: [], // 用于存储处理后的主单词段落
    processedExamples: []  // 用于存储处理后的示例单词段落数组
  },

  /**
   * 数据监听器
   */
  observers: {
    'currentIndex, phonicsRules': function(currentIndex, phonicsRules) {
      if (phonicsRules && phonicsRules.length > 0 && currentIndex >= 0 && currentIndex < phonicsRules.length) {
        const rule = phonicsRules[currentIndex];
        const subtypeKey = `${rule.type}_${rule.subtype}`;

        // 处理主单词和示例单词以进行高亮
        const mainWord = rule.examples && rule.examples.length > 0 ? rule.examples[0] : '';
        const processedMainWord = this._processWordForHighlighting(mainWord, rule);
        const processedExamples = (rule.examples || []).map(word => this._processWordForHighlighting(word, rule));

        this.setData({
          currentRule: {
            ...rule,
            type: rule.type || '',
            subtype: rule.subtype || '',
            subtypeDisplay: SUBTYPE_MAP[subtypeKey] || rule.subtype || '', // 使用更新后的SUBTYPE_MAP
            pronunciation_rule: rule.pronunciation_rule || rule.description || ''
          },
          processedMainWord: processedMainWord,
          processedExamples: processedExamples
        });
      } else {
        // 清空数据，避免显示旧内容
        this.setData({
          currentRule: {},
          processedMainWord: [],
          processedExamples: []
        });
      }
    }
  },

  /**
   * 组件的方法列表
   */
  methods: {

    /**
     * 处理单词，生成用于高亮显示的分段数组
     * @param {string} word 要处理的单词
     * @param {object} rule 当前规则对象 (可能包含 examples_detailed 或 highlight_graphemes)
     * @returns {Array<object>} [{text: string, highlight: boolean}]
     */
    _processWordForHighlighting(word, rule) {
      // 检查基本输入
      if (!word || !rule) { // 保持原有检查 rule.id 或其他必要字段
        // console.warn('[Highlighting] Invalid input: word or rule is missing/incomplete.', word, rule);
        return [{ text: word || '', highlight: false }];
      }

      // --- 新增：优先使用 detailed examples 结构进行高亮 ---
      if (rule.examples_detailed) {

        // console.log(word, rule.examples_detailed);

        const detailedExample = rule.examples_detailed.find(ex => ex.word === word);
        if (detailedExample && detailedExample.highlight_parts && detailedExample.highlight_parts.length > 0) {
          // console.log(`[Highlighting] Using detailed structure for "${word}"`);
          const segments = [];
          const highlightPositions = new Set();
          // 创建需要高亮的字符索引集合
          detailedExample.highlight_parts.forEach(part => {
            if (part.position !== undefined && part.position !== null) {
               // 假设 position 是单个字符的索引
               highlightPositions.add(part.position);
               // TODO: 如果未来 grapheme 可能包含多个字符，需要调整这里的逻辑，
               // 例如记录起始和结束位置，或者在循环中处理多字符匹配。
               // 目前假设 Schwa 高亮的是单个字母。
            } else {
              console.warn(`[Highlighting] Missing 'position' in highlight_parts for word "${word}", part:`, part);
            }
          });

          let currentSegment = { text: '', highlight: false };
          for (let i = 0; i < word.length; i++) {
            const shouldHighlight = highlightPositions.has(i);

            // 在段落开始或高亮状态变化时处理
            if (i === 0) {
              currentSegment.highlight = shouldHighlight;
            } else if (shouldHighlight !== currentSegment.highlight) {
              // 高亮状态改变，保存之前的段落
              if (currentSegment.text) {
                segments.push({ ...currentSegment }); // 使用扩展运算符复制对象
              }
              // 开始新的段落
              currentSegment = { text: '', highlight: shouldHighlight };
            }
            // 将当前字符添加到段落
            currentSegment.text += word[i];
          }
          // 保存最后一个段落
          if (currentSegment.text) {
            segments.push({ ...currentSegment });
          }

          // console.log('[Highlighting] Detailed Segments:', segments);
          // 基本检查：如果段落为空但单词存在，返回未高亮的单词
          if (segments.length === 0 && word) {
              console.warn(`[Highlighting] Generated empty segments for word "${word}" using detailed structure.`);
              return [{ text: word, highlight: false }];
          }
          return segments; // 返回基于 detailed structure 生成的片段
        }
         // 即使有 examples_detailed，但可能不包含当前单词的信息，则继续执行 fallback
         // console.log(`[Highlighting] Detailed structure exists for rule, but not for word "${word}". Falling back.`);
      }
      // --- 新增结束 ---


      // --- Fallback: 现有高亮逻辑 (基于 highlight_graphemes 或 letter) ---
      // console.log(`[Highlighting] Using standard highlighting logic for "${word}"`);

      // 优先使用 rule.highlight_graphemes，如果不存在或为空数组，则回退到 [rule.letter]
      let highlightMappings = (rule.highlight_graphemes && rule.highlight_graphemes.length > 0)
                              ? rule.highlight_graphemes
                              : [rule.letter]; // 使用 let 允许后续修改

      let searchParts = [];
      let vceVowels = new Set();
      const vePattern = /^([aeiou])[-_]e$/; // VCe 模式识别

      //console.log('[VCe Debug] Using highlightMappings:', highlightMappings);

      highlightMappings.forEach(part => {
        if (!part) return; // 跳过空值
        const match = part.match(vePattern);
        if (match) {
          const vowel = match[1];
          searchParts.push(vowel); // 只查找元音部分
          vceVowels.add(vowel);
          //console.log(`[VCe Debug] VCe pattern found: "${part}", added vowel "${vowel}" to vceVowels.`);
        } else {
          searchParts.push(part);
        }
      });

      //console.log('[VCe Debug] Final vceVowels Set:', vceVowels);
      //console.log('[VCe Debug] Final searchParts (before filter/sort):', searchParts);

      // 过滤掉空字符串并按长度排序，确保优先匹配长字符串
      searchParts = searchParts.filter(part => part && part.length > 0);
      searchParts.sort((a, b) => b.length - a.length);

      //console.log('[VCe Debug] Sorted searchParts:', searchParts);

      const segments = [];
      let currentIndex = 0;

      while (currentIndex < word.length) {
        let foundMatch = false;
        for (const part of searchParts) {
          // 检查 word 中从 currentIndex 开始的子串是否与 part 匹配
          if (word.startsWith(part, currentIndex)) {
            // console.log(`[VCe Debug] Potential match found for part: "${part}" at index ${currentIndex}. Checking VCe conditions...`);

            // --- VCe 条件检查和处理 ---
            // 条件1: 匹配的部分是单个元音字母 (part.length === 1)
            // 条件2: 这个元音字母在 VCe 规则的元音集合中 (vceVowels.has(part))
            // 条件3: 当前索引 + 2 小于单词长度 (保证后面有辅音和'e'的位置)
            // 条件4: 当前索引 + 2 的位置确实是字母 'e'
            const isVCeCandidate = part.length === 1 && vceVowels.has(part);
            let isVCeMatch = false;

            if (isVCeCandidate) {
                const consonantIndex = currentIndex + 1;
                const magicEIndex = currentIndex + 2;
                // 检查后面是否有足够的字符，并且是 辅音+e 的结构
                if (magicEIndex < word.length && word[magicEIndex] === 'e') {
                    // 确保中间是单个辅音字母 (更严格可以检查是否为辅音，但通常 VCe 结构如此)
                    // 简单的检查：中间字符不是元音
                    const middleChar = word[consonantIndex];
                    if (middleChar && !'aeiou'.includes(middleChar.toLowerCase())) {
                        // 确认这是单词结尾或后面没有紧跟字母（避免匹配类似 cakea 里的ake）
                         if (magicEIndex === word.length - 1 || (magicEIndex + 1 < word.length && !/[a-zA-Z]/.test(word[magicEIndex + 1]))) {
                             isVCeMatch = true;
                             //console.log(`[VCe Debug]   -> Confirmed VCe match for "${part}${middleChar}e"`);
                         } else {
                              //console.log(`[VCe Debug]   -> VCe candidate failed: "e" at index ${magicEIndex} is not at the end or followed by non-letter.`);
                         }
                    } else {
                         //console.log(`[VCe Debug]   -> VCe candidate failed: Character "${middleChar}" at index ${consonantIndex} is not a single consonant.`);
                    }
                } else {
                     //console.log(`[VCe Debug]   -> VCe candidate failed: Not enough characters or character at index ${magicEIndex} is not 'e'.`);
                }
            } else {
                 //console.log(`[VCe Debug]   -> Not a VCe candidate (part length != 1 or vowel not in vceVowels).`);
            }
            // --- VCe 处理结束 ---

            if (isVCeMatch) {
              // 应用 VCe 高亮: 高亮元音和结尾的 'e'
              segments.push({ text: part, highlight: true });             // Vowel
              segments.push({ text: word[currentIndex + 1], highlight: false }); // Consonant
              segments.push({ text: 'e', highlight: true });              // Magic e
              currentIndex += 3; // 跳过 Vowel + Consonant + e
            } else {
              // 应用普通高亮
              // console.log(`[VCe Debug]   -> Applying normal highlighting for "${part}"`);
              segments.push({ text: part, highlight: true });
              currentIndex += part.length; // 跳过匹配的部分
            }
            foundMatch = true;
            break; // 退出内层循环，从新的 currentIndex 继续查找
          }
        }

        if (!foundMatch) {
          // 如果所有 searchParts 都没有在当前位置匹配，则添加当前字符为非高亮
          segments.push({ text: word[currentIndex], highlight: false });
          currentIndex++;
        }
      }

      // --- 合并连续的非高亮/高亮段落 (保持不变) ---
      const finalSegments = [];
      let currentSegment = null; // 用于合并

      for (const segment of segments) {
        if (currentSegment && currentSegment.highlight === segment.highlight) {
          // 合并相同高亮状态的连续段落
          currentSegment.text += segment.text;
        } else {
          // 如果状态改变或首次进入，添加前一个段落（如果存在）并开始新段落
          if (currentSegment) {
            finalSegments.push(currentSegment);
          }
          currentSegment = { ...segment }; // 复制段落开始新的合并
        }
      }
      // 添加最后一个合并的段落
      if (currentSegment) {
        finalSegments.push(currentSegment);
      }
      // --- 合并逻辑结束 ---


      // console.log('[Highlighting] Standard Final Segments:', finalSegments);

      if (finalSegments.length === 0 && word) {
        // console.warn(`[Highlighting] Generated empty segments for word "${word}" using standard logic.`);
        return [{ text: word, highlight: false }];
      }

      return finalSegments; // 返回基于 fallback 逻辑生成的片段
    }, // --- _processWordForHighlighting 方法结束 ---

    /**
     * 前往下一步
     */
    goNext() {
      this.triggerEvent('next');
    },

    /**
     * 返回上一步
     */
    goPrev() {
      this.triggerEvent('prev');
    },

    /**
     * 处理音频播放事件
     */
    handlePlayAudio() {
      const audioUrl = this.data.currentRule?.audioUrl; // 兼容两种可能的字段名
      if (!audioUrl) {
        console.warn('No audio URL available for current rule:', this.data.currentRule);
        wx.showToast({ title: '暂无发音', icon: 'none' });
        return;
      }
      // 触发播放事件，让父组件处理实际播放逻辑
      this.triggerEvent('audioplay', { audioUrl });
    }
  }
})