


当前 微信小程序 云环境数据库有几个表：

duo_abc_learning_plan_items(学习计划每日任务表)
duo_abc_learning_plan_items(拼读规则表)
duo_abc_stories(故事表)


执行以下查询语句得到

// 查询 duo_abc_learning_plan_items 学习计划
```sql

db.collection('duo_abc_learning_plan_items')
  .where({
    day: 1
  })
  .field({
    _id: true,
    day: true,
    description: true,
    title: true,
    tasks: true
  })
  .get()
```

```json
[
  {
    "_id": "plan_day_001",
    "day": 1,
    "description": "学习辅音 /b/, /m/, /p/ 的发音规则",
    "tasks": [
      {
        "content_ids": [
          "phonics_consonant_basic_b_001",
          "phonics_consonant_basic_m_001",
          "phonics_consonant_basic_p_001"
        ],
        "duration": 20,
        "points": 10,
        "sub_title": "掌握 b, m, p 的发音",
        "title": "学习辅音 /b/, /m/, /p/",
        "type": "phonics"
      }
    ],
    "title": "基础辅音 (1)"
  }
]
```

// 查询拼读规则 

```sql

db.collection('duo_abc_phonics_rules')
  .where({
    _id: _.in(['phonics_consonant_basic_b_001',
      'phonics_consonant_basic_m_001',
      'phonics_consonant_basic_p_001'])
  })
  .field({
    _id: true,
    letter:true,
    phonetic: true,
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
      "bed",
      "bus"
    ],
    "letter": "b",
    "phonetic": "/b/"
  },
  {
    "_id": "phonics_consonant_basic_m_001",
    "examples": [
      "mom",
      "map",
      "mud",
      "mug",
      "mat"
    ],
    "letter": "m",
    "phonetic": "/m/"
  },
  {
    "_id": "phonics_consonant_basic_p_001",
    "examples": [
      "pig",
      "pen",
      "pat",
      "pot",
      "pan"
    ],
    "letter": "p",
    "phonetic": "/p/"
  }
]
```

// 查询 duo_abc_stories 数据
```sql

db.collection('duo_abc_stories')
  .where({
    day: 1
  })
  .field({
    _id: true,
    summary: true,
    title: true,
  })
  .get()
```

```json
[
  {
    "_id": "plan_28days_001_001",
    "summary": "妈妈、地图和公交车",
    "title": "Mom, Map, and Bus"
  }
]
```


基于以上梳理，可以看出 当前 每天学习计划 中 tasks 包含 "type": "phonics" 即拼读规则类型数据相关信息；
基于拼读规则的id可以查询到具体拼读规则的 examples 单词，
查询故事数据可以获取对应天数的 故事英文标题及中文标题；

当前有一个任务，更新 duo_abc_learning_plan_items的tasks字段，最终格式如下：

```json
    "tasks": [
        {
            "title": "短元音a 和 基础辅音b ",
            "type": "phonics",
            "content_ids": [
                "phonics_consonant_basic_b_001",
                "phonics_consonant_basic_d_001",
                "phonics_consonant_basic_f_001"
            ],
            "duration": 20.0,
            "points": 10.0,
            "sub_title": "a-/æ/ 和 b-/b/的发音规则"
        },
        {
            "duration": 30.0,
            "points": 20.0,
            "sub_title": "apple, bat 等 6个单词",
            "title": "a-/æ/ 和 b-/b/ 拼读单词",
            "type": "words"
        },
        {
            "points": 15.0,
            "sub_title": "一个苹果的故事",
            "title": "An Apple and a Bat",
            "type": "story",
            "content_ids": [
                "story_cat_dog_001"
            ],
            "duration": 20.0
        }
    ],
```

基于以上梳理：
1. 查询 duo_abc_learning_plan_items 对应 day 的 _id 及 tasks 数据， 保留 tasks 保留 原来的 "type": "phonics" 所有数据
2. 基于当天"type": "phonics"的 content_ids 数据查询 duo_abc_phonics_rules 的 对应 letter，phonetic，exampls 数据， 为 tasks 新增  "type": "words" 数据， "title" 为 各拼读规则的 letter-phonetic 加"拼读单词", sub_title 为 各拼读规则的 exampls 首单词以及所有exampls的总长度及单词总个数
3. 基于对应的 day 查询 duo_abc_stories _id, summary, title, 数据， 为 tasks 新增  "type": "story" 数据， title 为 title， sub_title 为 summary， content_ids 为 [_id]
4， 基于以上将所有数据拼成新的 tasks 数据，更新到 duo_abc_learning_plan_items 对应 day 的 tasks 数据中


基于以上梳理，确认 此任务的执行步骤，输出对应的云函数代码， 一定要用中文回答


duo_abc_learning_plan_items

当前 duo_abc_learning_plan_items 数据表 一共有 28条数据，完善一下以上云函数，使得云函数可以一致性更新所有duo_abc_learning_plan_items 数据