/**
 * 构建带 JWT 桥接的 H5 URL（web-view 用）
 * 无 JWT 时返回空串，避免 web-view 打开未登录 H5 导致白屏。
 */
function getApp_() {
  return getApp();
}

const MP_LOGIN = "/mp/login";

function normalizePath(path) {
  if (!path || path === "/") return "/";
  return path.startsWith("/") ? path : `/${path}`;
}

function buildBridgeUrl(path) {
  const app = getApp_();
  const base =
    app && app.globalData && app.globalData.baseUrl
      ? app.globalData.baseUrl.replace(/\/$/, "")
      : "";
  const jwt = app && app.globalData && app.globalData.jwt ? app.globalData.jwt : "";
  const to = normalizePath(path);
  if (!base || !jwt) return "";
  return `${base}/mp/bridge?t=${encodeURIComponent(jwt)}&to=${encodeURIComponent(to)}`;
}

function openH5(path) {
  const p = normalizePath(path);
  wx.reLaunch({
    url: `/pages/web/index?path=${encodeURIComponent(p)}`,
  });
}

module.exports = {
  buildBridgeUrl,
  openH5,
  normalizePath,
  MP_LOGIN,
};
