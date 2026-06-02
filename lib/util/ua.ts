/** 手机 / 平板浏览器（含微信内置） */
export function isMobileUa(): boolean {
  if (typeof navigator === "undefined") return false;
  return /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent);
}

/** 微信内置浏览器（服务号 H5 / 朋友圈打开）；测试可传入 UA 字符串 */
export function isWechatUA(ua?: string | null): boolean {
  const s = ua ?? (typeof navigator !== "undefined" ? navigator.userAgent : "");
  if (!s) return false;
  return /MicroMessenger/i.test(s);
}

/** @deprecated 用 isWechatUA */
export function isWeChatInAppBrowser(): boolean {
  return isWechatUA();
}

export function isAndroidUa(): boolean {
  if (typeof navigator === "undefined") return false;
  return /Android/i.test(navigator.userAgent);
}

/** 安卓 + 微信：X5 内核，软键盘与 visualViewport 行为与 iOS/Safari 差异大 */
export function isWeChatAndroidWebView(): boolean {
  return isWeChatInAppBrowser() && isAndroidUa();
}
