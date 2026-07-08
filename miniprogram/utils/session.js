const api = require("./api.js");
const { openH5, MP_LOGIN } = require("./h5.js");

let enterAppPending = false;

function needsOnboarding(profiles) {
  const list = Array.isArray(profiles) ? profiles : [];
  const def = list.find((p) => p.is_default);
  if (!def) return true;
  return def.birth_place === "未填" || def.gender === "other";
}

function resolveTargetPath(profiles) {
  return needsOnboarding(profiles) ? "/onboarding" : "/";
}

function enterWithPhoneCheck(path) {
  openH5(path);
}

function enterApp(forcedPath) {
  const app = getApp();
  if (!app || !app.globalData || !app.globalData.jwt) {
    openH5(MP_LOGIN);
    return;
  }

  if (forcedPath) {
    enterWithPhoneCheck(forcedPath);
    return;
  }

  if (enterAppPending) return;
  enterAppPending = true;

  api
    .get("/api/me/profiles")
    .then((res) => {
      const profiles = (res && res.data) || [];
      enterWithPhoneCheck(resolveTargetPath(profiles));
    })
    .catch((err) => {
      if (err && err.code === "UNAUTHORIZED") return;
      enterWithPhoneCheck("/");
    })
    .finally(() => {
      enterAppPending = false;
    });
}

module.exports = {
  needsOnboarding,
  resolveTargetPath,
  enterWithPhoneCheck,
  enterApp,
};
