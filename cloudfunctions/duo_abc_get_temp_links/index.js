const cloud = require('wx-server-sdk')
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })

exports.main = async (event, context) => {
  const { fileList } = event
  if (!fileList || !Array.isArray(fileList) || fileList.length === 0) {
    return {
      code: -1,
      message: 'fileList is required and must be a non-empty array.',
      data: null
    }
  }

  try {
    const result = await cloud.getTempFileURL({
      fileList: fileList,
    })
    return {
      code: 0,
      message: 'success',
      data: result // result already contains fileList
    }
  } catch (error) {
    console.error('getTempFileURL failed:', error)
    return {
      code: -1,
      message: 'Failed to get temporary file URL. ' + error.message,
      data: null
    }
  }
} 