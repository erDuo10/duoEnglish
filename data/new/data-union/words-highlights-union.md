

1. 当前有一个微信小程序，其中有两个关于 单词的 数据表 duo_abc_words(单词基础信息表) 和 duo_abc_highlights(单词拼读规则高亮表) ； duo_abc_words表中，相同 word 由于 不同 phonics_rule_id 导致 _id不同
2. 执行以下两个查询可以获取以下结果， 可以 看到 其中 有一些 phonics_rule_id(拼读规则id)和word(单词拼写)以及_id(单词主键)
3. 现在有一个任务：将 duo_abc_highlights 表中 phonics_highlight_parts 属性更新到duo_abc_words表中相同_id的数据中
4. 执行任务前，先确认一下当前数据的问题：
        4.1. 需要确认一下现在 duo_abc_words 表中 与 duo_abc_highlights 表中 相同 word 相同 phonics_rule_id 的情况下 _id 相同

基于以上梳理一下执行此任务的详细过程        


// 查询 单词
db.collection('duo_abc_words')
  .where({
    phonics_rule_id: 'phonics_consonant_basic_b_001'
  }).field({
    _id: true,
    word: true,
    phonics_rule_id: true
  })
  .get()


  ```json
  [
  {
    "_id": "word_bat_001",
    "phonics_rule_id": "phonics_consonant_basic_b_001",
    "word": "bat"
  },
  {
    "_id": "word_ball_001",
    "phonics_rule_id": "phonics_consonant_basic_b_001",
    "word": "ball"
  },
  {
    "_id": "word_big_001",
    "phonics_rule_id": "phonics_consonant_basic_b_001",
    "word": "big"
  },
  {
    "_id": "word_bed_001",
    "phonics_rule_id": "phonics_consonant_basic_b_001",
    "word": "bed"
  },
  {
    "_id": "word_bus_001",
    "phonics_rule_id": "phonics_consonant_basic_b_001",
    "word": "bus"
  }
]
  ```


_id,word,phonics_rule_id

// 查询 高亮
db.collection('duo_abc_highlights')
  .where({
    phonics_rule_id: 'phonics_consonant_basic_b_001'
  }).field({
    _id: true,
    word: true,
    phonics_rule_id: true,
    phonics_highlight_parts: true
  })
  .get()


[
  {
    "_id": "word_bat_001",
    "phonics_highlight_parts": [
      {
        "grapheme": "b",
        "phonetic": "/b/",
        "positions": [
          0
        ]
      }
    ],
    "phonics_rule_id": "phonics_consonant_basic_b_001",
    "word": "bat"
  },
  {
    "_id": "word_ball_001",
    "phonics_highlight_parts": [
      {
        "grapheme": "b",
        "phonetic": "/b/",
        "positions": [
          0
        ]
      }
    ],
    "phonics_rule_id": "phonics_consonant_basic_b_001",
    "word": "ball"
  },
  {
    "_id": "word_big_001",
    "phonics_highlight_parts": [
      {
        "grapheme": "b",
        "phonetic": "/b/",
        "positions": [
          0
        ]
      }
    ],
    "phonics_rule_id": "phonics_consonant_basic_b_001",
    "word": "big"
  },
  {
    "_id": "word_bed_001",
    "phonics_highlight_parts": [
      {
        "grapheme": "b",
        "phonetic": "/b/",
        "positions": [
          0
        ]
      }
    ],
    "phonics_rule_id": "phonics_consonant_basic_b_001",
    "word": "bed"
  },
  {
    "_id": "word_bus_001",
    "phonics_highlight_parts": [
      {
        "grapheme": "b",
        "phonetic": "/b/",
        "positions": [
          0
        ]
      }
    ],
    "phonics_rule_id": "phonics_consonant_basic_b_001",
    "word": "bus"
  }
]