const { isLoggedOut } = require("../../utils/auth.js");
const { MP_LOGIN, openH5 } = require("../../utils/h5.js");

Page({
  onLoad() {
    const app = getApp();
    if (isLoggedOut()) {
      openH5(MP_LOGIN);
      return;
    }
    if (app.globalData.jwt) {
      app.bootstrapReturningUser();
      return;
    }
    openH5(MP_LOGIN);
  },
});
