const { buildBridgeUrl } = require("../../utils/h5.js");
const { clearAuth, markLoggedOut, clearLoggedOut } = require("../../utils/auth.js");
const { MP_LOGIN } = require("../../utils/h5.js");

Page({
  data: {
    url: "",
    error: "",
    path: "/",
    waiting: true,
  },

  onLoad(options) {
    const raw = options.path ? decodeURIComponent(options.path) : "/";
    this.setData({ path: raw });

    const app = getApp();
    if (options.from === "logout") {
      clearAuth(app);
      markLoggedOut();
      app.ensureWxSession();
      return;
    }

    if (options.expired === "1") {
      // mini-bridge 校验 JWT 失败（过期/被篡改）回跳到这里：清掉旧 JWT，
      // 重新走一次 wx.login 换新身份，onAuthReady 会自动带着新 jwt 重新加载 path。
      clearAuth(app);
      app.ensureWxSession();
      return;
    }

    if (options.entered === "1") {
      clearLoggedOut();
    }

    this.bootWeb(app);
  },

  onShow() {
    const app = getApp();
    if (app.globalData.jwt) {
      this.loadUrl();
      return;
    }
    if (!app.loginInProgress) {
      app.ensureWxSession();
    }
  },

  onAuthReady() {
    this.setData({ error: "", url: "", waiting: true });
    this.loadUrl();
  },

  bootWeb(app) {
    if (!app.globalData.jwt) {
      app.ensureWxSession();
      return;
    }
    this.loadUrl();
  },

  loadUrl() {
    const app = getApp();
    const jwt = app && app.globalData && app.globalData.jwt;
    if (!jwt) {
      this.setData({ waiting: true, url: "", error: "" });
      return;
    }

    const url = buildBridgeUrl(this.data.path);
    if (!url) {
      this.setData({ waiting: true, url: "", error: "" });
      return;
    }

    if (url !== this.data.url) {
      this.setData({ url, error: "", waiting: false });
    } else {
      this.setData({ waiting: false });
    }
  },

  onWebLoad() {
    this.setData({ error: "", waiting: false });
  },

  onWebError(e) {
    console.error("[web-view] error", e.detail);
    this.setData({
      waiting: false,
      error: "网页加载失败，请检查业务域名 fuxiaoyun.cn 是否已配置",
      url: "",
    });
  },

  retry() {
    this.setData({ url: "", error: "", waiting: true });
    this.bootWeb(getApp());
  },
});
