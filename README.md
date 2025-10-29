# 多多英语自然拼读小程序

这是一个基于微信小程序平台开发的英语自然拼读学习应用。

## 项目介绍

本项目旨在帮助用户通过自然拼读法学习英语发音，包含以下主要功能：

- 自然拼读规则学习
- 单词练习
- 故事阅读
- 进度跟踪
- 音频播放与录音评测

## 开发环境配置

1. 克隆项目
```bash
git clone [repository-url]
cd duoEnglish
```

2. 配置云环境
- 复制 `miniprogram/config/cloudConfig.example.js` 为 `cloudConfig.js`
- 在 `cloudConfig.js` 中填入你的云环境配置：
  - resourceAppid：微信小程序 AppID
  - resourceEnv：云开发环境 ID

3. 安装依赖
```bash
# 在 cloudfunctions 目录下的每个云函数目录中运行
cd cloudfunctions/[function-name]
npm install
```

## 项目结构

- `miniprogram/`：小程序源码
  - `components/`：自定义组件
  - `pages/`：页面文件
  - `services/`：服务层
  - `utils/`：工具函数
- `cloudfunctions/`：云函数
- `data/`：静态数据

## 开发说明

1. 使用微信开发者工具打开项目
2. 确保已开通云开发功能
3. 上传并部署所有云函数
4. 编译运行小程序

## 注意事项

- 请勿直接提交 `cloudConfig.js` 配置文件
- 遵循代码规范和提交规范
- 保持文件结构清晰

## 贡献指南

1. Fork 本仓库
2. 创建您的特性分支 (`git checkout -b feature/AmazingFeature`)
3. 提交您的更改 (`git commit -m 'Add some AmazingFeature'`)
4. 推送到分支 (`git push origin feature/AmazingFeature`)
5. 发起 Pull Request

## 许可证

[选择合适的开源许可证]
