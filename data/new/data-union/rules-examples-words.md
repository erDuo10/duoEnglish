



当前有一个微信小程序云环境数据库，其中 有两个表结构 duo_abc_phonics_rules(拼读规则表)， duo_abc_words(单词表)；

执行以下两个查询语句


- 查询 拼读规则表中对应 phonics_consonant_basic_b_001 的 examples 数据
```sql
db.collection('duo_abc_phonics_rules')
  .where({
    _id: 'phonics_consonant_basic_b_001'
  })
  .field({
    _id: true,
    examples: true
  })
  .get()
```

```json
[
  {
    "_id": "phonics_consonant_basic_b_001",
    "examples": [
      "bat",
      "ball",
      "big",
      "bed"
    ]
  }
]
```

- 查询单词表中 对应拼读规则的 单词数据

```sql
db.collection('duo_abc_words')
  .where({
    phonics_rule_id: 'phonics_consonant_basic_b_001'
  }).field({
    word: true,
    phonics_rule_id: true
  })
  .get()
```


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

基于以上可以看出，  duo_abc_words 表中的  phonics_rule_id 来源于 duo_abc_phonics_rules 的 id

现在准备实现一个任务，  更新 duo_abc_words 表中 每个 phonics_rule_id 的 examples 为 对应 duo_abc_phonics_rules 表中的 word 集合数组，


基于以上梳理一下当前数据以及执行此任务的具体步骤，输出执行此任务的 具体 云函数 代码， 一定要用中文回答