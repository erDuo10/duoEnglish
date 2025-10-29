// Depends on tencentcloud-sdk-nodejs version 4.0.3 or higher
const tencentcloud = require("tencentcloud-sdk-nodejs");

exports.main = async (event, context) => {
  // --- 修改点 1: 从环境变量获取密钥 ---
  // 从云函数环境变量中读取 SecretId 和 SecretKey
  // 你需要在云函数控制台为此函数配置这两个环境变量
  const secretId = process.env.TENCENT_SOE_SECRET_ID;
  const secretKey = process.env.TENCENT_SOE_SECRET_KEY;

  // 检查环境变量是否配置
  if (!secretId || !secretKey) {
    console.error('云函数环境变量 TENCENT_SOE_SECRET_ID 或 TENCENT_SOE_SECRET_KEY 未配置');
    // 返回错误，避免后续调用失败
    return {
      code: 500, // 或者其他自定义错误码
      message: "云函数内部错误：密钥未配置",
      error: "Environment variables TENCENT_SOE_SECRET_ID or TENCENT_SOE_SECRET_KEY not set."
    };
  }
  // --- 修改结束 ---

  const StsClient = tencentcloud.sts.v20180813.Client;

  // 实例化一个认证对象，入参需要传入腾讯云账户secretId，secretKey
  const clientConfig = {
    credential: {
      // --- 修改点 2: 使用从环境变量获取的密钥 ---
      secretId: secretId,   // 使用从环境变量读取的 SecretId
      secretKey: secretKey, // 使用从环境变量读取的 SecretKey
      // --- 修改结束 ---
    },
    region: "ap-beijing", // 地域保持不变或根据你的服务地域修改
    profile: {
      httpProfile: {
        endpoint: "sts.tencentcloudapi.com",
      },
    },
  };

  // 实例化要请求产品的client对象,clientProfile是可选的
  const client = new StsClient(clientConfig);

  // 权限策略 (Policy) 保持不变
  const policy = {
    version: '2.0',
    statement: {
      effect: 'allow',
      action: ['soe:TransmitOralProcessWithInit'], // 限定为 SOE 评测权限
      resource: '*' // 允许访问所有 SOE 相关资源，也可以根据需要限定得更具体
    }
  };

  // 请求参数 (Params) 保持不变
  const params = {
    "Name": "soe", // 自定义名称
    "Policy": encodeURIComponent(JSON.stringify(policy)) // 传入权限策略
  };

  try {
    // 调用 STS 服务获取临时凭证
    const result = await client.GetFederationToken(params);
    console.log('成功获取临时凭证:', result); // 可以在日志中查看获取的凭证信息（生产环境建议脱敏）
    // 直接返回 STS 接口的完整结果，其中包含了 Credentials 对象
    return result;
  } catch (error) {
    console.error('获取临时凭证失败:', error);
    // 返回详细错误信息，方便排查
    return {
      code: error.code || 500, // 使用 STS 返回的错误码或通用错误码
      message: `获取临时凭证失败: ${error.message}`,
      error: error
    };
  }
}; 
