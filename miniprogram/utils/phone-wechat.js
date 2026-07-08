const api = require("./api.js");

function applyAuth(data) {
  if (!data || !data.jwt || !data.uid) return false;
  const app = getApp();
  app.globalData.jwt = data.jwt;
  app.globalData.uid = data.uid;
  wx.setStorageSync("qy:auth", { jwt: data.jwt, uid: data.uid });
  return true;
}

/**
 * 提交 getPhoneNumber 返回的 code，完成绑号或按手机号登录老账号。
 */
function submitPhoneCode(code) {
  const app = getApp();
  if (!app.globalData.jwt) {
    return Promise.reject(new Error("请先完成微信登录"));
  }
  return api.post("/api/me/phone/wechat", { code }).then((data) => {
    if (data && data.jwt) applyAuth(data);
    return data;
  });
}

module.exports = {
  applyAuth,
  submitPhoneCode,
};
