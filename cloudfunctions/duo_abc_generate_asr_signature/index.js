// 云函数入口文件
const cloud = require('wx-server-sdk')
// 引入 crypto-js 库用于 HmacSHA1 计算
// 你需要在云函数的目录下执行 npm install crypto-js
const CryptoJS = require('crypto-js')

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV }) // 使用当前云环境

// !!! 安全警告：请勿将 SecretKey 硬编码在此处 !!!
// 推荐使用云函数的环境变量来配置密钥
// 获取环境变量（需要在云函数控制台配置）
const SECRET_KEY = process.env.TENCENT_ASR_SECRET_KEY
// const SECRET_ID = process.env.TENCENT_ASR_SECRET_ID; // SecretID 通常包含在 signStr 中，这里可能不需要

// 云函数入口函数
exports.main = async (event, context) => {
  const { signStr } = event // 从前端接收待签名字符串

  if (!SECRET_KEY) {
    console.error('云函数环境变量 TENCENT_ASR_SECRET_KEY 未配置')
    return { code: 500, message: '服务器内部错误：签名密钥未配置' }
  }

  if (!signStr || typeof signStr !== 'string') {
    return { code: 400, message: '无效的签名请求：缺少 signStr 参数' }
  }

  try {
    // 使用 CryptoJS 计算 HmacSHA1 签名
    const hash = CryptoJS.HmacSHA1(signStr, SECRET_KEY)
    // 将签名结果转换为 Base64 编码
    const signature = CryptoJS.enc.Base64.stringify(hash)

    console.log(`Generated signature for str: ${signStr}`) // 打印日志，生产环境可移除

    // 返回签名结果
    return {
      code: 0,
      message: '签名生成成功',
      data: {
        signature: signature // 返回 Base64 编码的签名字符串
      }
    }
  } catch (error) {
    console.error('生成签名时出错:', error)
    return { code: 500, message: '服务器内部错误：签名计算失败' }
  }
}