const LOGGED_OUT_KEY = "qy:logged_out";

/** 清空小程序侧登录态（storage + globalData） */
function clearAuth(app) {
  wx.removeStorageSync("qy:auth");
  if (app && app.globalData) {
    app.globalData.jwt = "";
    app.globalData.uid = "";
    app.globalData.isNew = false;
  }
}

function markLoggedOut() {
  wx.setStorageSync(LOGGED_OUT_KEY, true);
}

function clearLoggedOut() {
  wx.removeStorageSync(LOGGED_OUT_KEY);
}

function isLoggedOut() {
  return !!wx.getStorageSync(LOGGED_OUT_KEY);
}

module.exports = {
  clearAuth,
  markLoggedOut,
  clearLoggedOut,
  isLoggedOut,
};
