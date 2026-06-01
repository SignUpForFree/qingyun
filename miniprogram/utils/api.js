/**
 * api.js — 小程序 wx.request Promise 化封装
 *
 * 自动：
 *   - 拼 baseUrl（取自 globalData.baseUrl）
 *   - 带 Authorization: Bearer <jwt>（除非 options.skipAuth）
 *   - 401 时清空缓存重新 wx.login
 *   - 解析 CONTENT_BLOCKED 等结构化错误
 */

const CONTENT_BLOCKED_CODE = "CONTENT_BLOCKED";

function getApp_() {
  return getApp();
}

function parseErrorBody(data) {
  if (!data || typeof data !== "object") return {};
  return {
    message: data.error || data.message || "",
    code: data.code || "",
    retract: data.retract || null,
    matched: data.matched || [],
  };
}

function request(method, path, data, options = {}) {
  const app = getApp_();
  const url = (app && app.globalData && app.globalData.baseUrl ? app.globalData.baseUrl : "") + path;

  const header = {
    "content-type": "application/json",
  };
  if (!options.skipAuth && app && app.globalData && app.globalData.jwt) {
    header.Authorization = "Bearer " + app.globalData.jwt;
  }

  return new Promise((resolve, reject) => {
    wx.request({
      url,
      method,
      data,
      header,
      timeout: 60000,
      success(res) {
        if (res.statusCode === 401) {
          wx.removeStorageSync("qy:auth");
          if (app && typeof app.login === "function") app.login();
          const err = new Error("unauthorized");
          err.code = "UNAUTHORIZED";
          reject(err);
          return;
        }
        if (res.statusCode >= 200 && res.statusCode < 300) {
          resolve(res.data);
        } else {
          const parsed = parseErrorBody(res.data);
          const err = new Error(
            parsed.message || "HTTP " + res.statusCode,
          );
          err.statusCode = res.statusCode;
          err.code = parsed.code;
          err.retract = parsed.retract;
          err.matched = parsed.matched;
          err.raw = res.data;
          reject(err);
        }
      },
      fail(err) {
        reject(err);
      },
    });
  });
}

module.exports = {
  CONTENT_BLOCKED_CODE,
  get: (path, options) => request("GET", path, undefined, options),
  post: (path, data, options) => request("POST", path, data, options),
  put: (path, data, options) => request("PUT", path, data, options),
  del: (path, options) => request("DELETE", path, undefined, options),
};
