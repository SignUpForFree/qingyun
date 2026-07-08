const api = require("./utils/api.js");
const { clearAuth, isLoggedOut, clearLoggedOut } = require("./utils/auth.js");
const { enterApp } = require("./utils/session.js");
const { openH5, MP_LOGIN } = require("./utils/h5.js");

App({
  globalData: {
    baseUrl: "https://fuxiaoyun.cn",
    jwt: "",
    uid: "",
    isNew: false,
  },

  loginInProgress: false,

  onLaunch() {
    if (isLoggedOut()) {
      clearAuth(this);
      return;
    }
    const cached = wx.getStorageSync("qy:auth");
    if (cached && cached.jwt && cached.uid) {
      this.globalData.jwt = cached.jwt;
      this.globalData.uid = cached.uid;
      this.bootstrapReturningUser();
    }
  },

  /** 老用户：已绑手机 → 首页；未绑 → H5 登录页 */
  bootstrapReturningUser() {
    if (!this.globalData.jwt) {
      openH5(MP_LOGIN);
      return;
    }
    api
      .get("/api/me/phone")
      .then((data) => {
        if (data && data.phone) {
          enterApp();
        } else {
          openH5(MP_LOGIN);
        }
      })
      .catch((err) => {
        if (err && err.code === "UNAUTHORIZED") {
          openH5(MP_LOGIN);
          return;
        }
        enterApp();
      });
  },

  ensureWxSession() {
    this.login({ autoEnter: false });
  },

  notifyAuthReady() {
    const pages = getCurrentPages();
    const top = pages[pages.length - 1];
    if (top && typeof top.onAuthReady === "function") {
      top.onAuthReady();
    }
  },

  login(opts = {}) {
    if (this.loginInProgress) return;
    this.loginInProgress = true;
    const autoEnter = opts.autoEnter === true;
    const that = this;

    wx.login({
      success(res) {
        if (!res.code) {
          that.loginInProgress = false;
          wx.showToast({ title: "微信登录失败", icon: "none" });
          that.notifyAuthReady();
          return;
        }
        api
          .post("/api/auth/wechat-mini", { code: res.code }, { skipAuth: true })
          .then((data) => {
            if (data && data.jwt && data.uid) {
              that.globalData.jwt = data.jwt;
              that.globalData.uid = data.uid;
              that.globalData.isNew = !!data.isNew;
              wx.setStorageSync("qy:auth", {
                jwt: data.jwt,
                uid: data.uid,
              });
              if (autoEnter) {
                clearLoggedOut();
                enterApp();
              } else {
                that.notifyAuthReady();
              }
            } else {
              wx.showToast({ title: "登录失败", icon: "none" });
              that.notifyAuthReady();
            }
          })
          .catch((err) => {
            console.error("[login] failed", err);
            wx.showToast({ title: "微信连接失败，请重试", icon: "none" });
            that.notifyAuthReady();
          })
          .finally(() => {
            that.loginInProgress = false;
          });
      },
      fail(err) {
        that.loginInProgress = false;
        console.error("[wx.login] fail", err);
        wx.showToast({ title: "微信登录不可用", icon: "none" });
        that.notifyAuthReady();
      },
    });
  },

  logoutLocal() {
    const { markLoggedOut } = require("./utils/auth.js");
    clearAuth(this);
    markLoggedOut();
  },
});
