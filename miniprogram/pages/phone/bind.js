const { openH5 } = require("../../utils/h5.js");
const { submitPhoneCode } = require("../../utils/phone-wechat.js");

Page({
  data: {
    targetPath: "/",
    binding: false,
    mode: "bind",
    isLogin: false,
    // wx.login() 是异步的：按钮必须等 onAuthReady 确认拿到 jwt 后才可点，
    // 否则用户手快先点了 getPhoneNumber，那次授权的 code 会因为
    // app.login() 的 loginInProgress 互斥锁被静默吃掉（拿不到 jwt 直接
    // return，且没有任何重试提示）。
    wxReady: false,
  },

  onLoad(options) {
    const path = options.path ? decodeURIComponent(options.path) : "/";
    const mode = options.mode === "login" ? "login" : "bind";
    this.setData({
      targetPath: path,
      mode,
      isLogin: mode === "login",
      wxReady: false,
    });

    const app = getApp();
    if (app.globalData.jwt) {
      this.setData({ wxReady: true });
      return;
    }
    if (typeof app.login === "function") app.login();
  },

  onAuthReady() {
    const app = getApp();
    this.setData({ wxReady: !!app.globalData.jwt });
    if (!app.globalData.jwt) {
      wx.showToast({ title: "微信连接失败，请重试", icon: "none" });
    }
  },

  onGetPhone(e) {
    if (this.data.binding) return;

    if (e.detail.errno === 1400001) {
      wx.showToast({ title: "手机号额度已用完", icon: "none" });
      if (!this.data.isLogin) this.skip();
      return;
    }

    const code = e.detail.code;
    if (!code) {
      wx.showToast({ title: "需要授权手机号", icon: "none" });
      return;
    }

    const app = getApp();
    if (!app.globalData.jwt) {
      // 正常情况下按钮已经因 wxReady=false 被禁用，走不到这里；
      // 留一道兜底，避免极端时序下 code 被吞掉却毫无反馈。
      wx.showToast({ title: "微信连接中，请稍候重试", icon: "none" });
      if (typeof app.login === "function") app.login();
      return;
    }

    this.setData({ binding: true });
    submitPhoneCode(code)
      .then((data) => {
        const msg =
          data && data.switchedAccount
            ? "已登录原账号"
            : this.data.isLogin
              ? "登录成功"
              : "绑定成功";
        wx.showToast({ title: msg, icon: "success" });
        openH5(this.data.targetPath);
      })
      .catch((err) => {
        wx.showToast({ title: (err && err.message) || "操作失败", icon: "none" });
      })
      .finally(() => {
        this.setData({ binding: false });
      });
  },

  skip() {
    if (this.data.isLogin) {
      wx.navigateBack({ fail: () => openH5(this.data.targetPath) });
      return;
    }
    openH5(this.data.targetPath);
  },
});
