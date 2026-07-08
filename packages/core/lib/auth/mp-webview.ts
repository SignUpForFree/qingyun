"use client";

const MP_LOGIN_PATH = "/mp/login";

/**
 * 是否在小程序 web-view 内打开的 H5
 *
 * 注意：`wx.miniProgram.*` 系列接口需要页面引入微信 JSSDK
 * （见 app/layout.tsx 按 UA 条件注入的 <script jweixin>），且要等
 * `WeixinJSBridgeReady` 之后才可靠可用（见 whenWxBridgeReady）。
 * 但"是否处于小程序环境"这件事不必等 JSSDK ——微信官方文档明确：
 * 7.0.0 起 UA 里会带 `miniProgram` 字样，同步可读，不依赖任何脚本加载时序，
 * 用它做检测比查 `window.wx.miniProgram` 更稳（后者在 JSSDK 未加载完成前
 * 恒为 undefined，会把小程序内的 H5 误判成普通浏览器，导致展示了不该出现的
 * 短信登录表单——这正是"H5 登录与小程序登录冲突"的根因）。
 */
export function isMiniProgramWebView(): boolean {
  if (typeof window === "undefined") return false;
  const ua = window.navigator.userAgent || "";
  if (/miniProgram/i.test(ua)) return true;
  const w = window as Window & {
    __wxjs_environment?: string;
    wx?: { miniProgram?: { navigateTo?: unknown } };
  };
  if (w.__wxjs_environment === "miniprogram") return true;
  return Boolean(
    w.wx && w.wx.miniProgram && typeof w.wx.miniProgram.navigateTo === "function",
  );
}

type MiniProgramBridge = {
  navigateTo: (opts: { url: string }) => void;
  reLaunch: (opts: { url: string }) => void;
};

/**
 * 等微信 JSSDK 桥接就绪后再执行 —— `wx.miniProgram.navigateTo/reLaunch`
 * 在 `WeixinJSBridgeReady` 事件触发前调用会静默失效（官方文档明确要求）。
 * 已就绪则同步执行；否则监听一次性事件，并兜底一个超时避免非微信环境卡住。
 */
function whenWxBridgeReady(cb: () => void): void {
  if (typeof window === "undefined" || typeof document === "undefined") return;
  const w = window as Window & { WeixinJSBridge?: { invoke?: unknown } };
  if (w.WeixinJSBridge && typeof w.WeixinJSBridge.invoke === "function") {
    cb();
    return;
  }
  let done = false;
  const run = () => {
    if (done) return;
    done = true;
    cb();
  };
  document.addEventListener("WeixinJSBridgeReady", run, { once: true });
  // 兜底：极少数机型不触发该事件，1.5s 后仍强制尝试一次
  setTimeout(run, 1500);
}

function getMiniProgramBridge(): MiniProgramBridge | null {
  if (typeof window === "undefined") return null;
  const wxObj = (window as Window & { wx?: { miniProgram?: MiniProgramBridge } }).wx;
  if (!wxObj?.miniProgram) return null;
  return wxObj.miniProgram;
}

/** 桥接调用：找不到 wx.miniProgram 也不报错，静默跳过（非小程序环境） */
function callBridge(fn: (mp: MiniProgramBridge) => void): void {
  whenWxBridgeReady(() => {
    const mp = getMiniProgramBridge();
    if (mp) fn(mp);
  });
}

function webShellUrl(h5Path: string, extraQuery = ""): string {
  const path = encodeURIComponent(h5Path);
  return `/pages/web/index?path=${path}${extraQuery}`;
}

/**
 * 从 H5 拉起小程序原生页，触发 getPhoneNumber（web-view 内无法直接调微信组件）。
 */
export function openMiniPhoneAuth(opts: { path?: string; mode?: "login" | "bind" } = {}): void {
  const path = opts.path ?? "/";
  const mode = opts.mode ?? "login";
  callBridge((mp) =>
    mp.navigateTo({
      url: `/pages/phone/bind?mode=${mode}&path=${encodeURIComponent(path)}`,
    }),
  );
}

/** 打开 H5 登录页（小程序壳加载 web-view） */
export function openMiniH5Login(fromLogout = false): void {
  const extra = fromLogout ? "&from=logout" : "";
  callBridge((mp) => mp.reLaunch({ url: webShellUrl(MP_LOGIN_PATH, extra) }));
}

/** 跳过绑手机，直接进入 H5 目标页 */
export function miniProgramEnterHome(h5Path = "/"): void {
  callBridge((mp) => mp.reLaunch({ url: webShellUrl(h5Path, "&entered=1") }));
}

/**
 * mini-bridge（JWT → Cookie）校验失败时调用：小程序侧 globalData.jwt 已经
 * 失效但 H5 这边无法直接改写原生全局状态，只能整页 reLaunch 回 web 壳，
 * 由壳的 onLoad 识别 `expired=1` 清掉旧 JWT 并重新走一次 wx.login。
 */
export function forceMiniRelogin(targetPath = "/"): void {
  callBridge((mp) =>
    mp.reLaunch({ url: webShellUrl(targetPath, "&expired=1") }),
  );
}

/** @deprecated 使用 openMiniH5Login */
export function openMiniRelogin(fromLogout = false): void {
  openMiniH5Login(fromLogout);
}

export { MP_LOGIN_PATH };
