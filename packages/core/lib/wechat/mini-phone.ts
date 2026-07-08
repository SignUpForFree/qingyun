import "server-only";

/**
 * 小程序手机号快速验证（getPhoneNumber → code → 服务端换号）
 *
 * 文档：https://developers.weixin.qq.com/miniprogram/dev/OpenApiDoc/user-info/phone-number/getPhoneNumber.html
 *
 * 每个小程序账号有 1000 次免费额度（公众平台 → 付费管理 → 手机号快速验证组件）。
 */

const SAFETY_BUFFER_MS = 60_000;

interface CachedToken {
  value: string;
  expiresAt: number;
}

let mem: CachedToken | null = null;

export class WechatMiniPhoneError extends Error {
  readonly errcode: number;
  readonly raw: unknown;
  constructor(message: string, errcode: number, raw: unknown) {
    super(message);
    this.errcode = errcode;
    this.raw = raw;
    this.name = "WechatMiniPhoneError";
  }
}

function readMiniConfig(): { appid: string; secret: string } {
  return {
    appid: process.env.WECHAT_MINI_APPID ?? "",
    secret: process.env.WECHAT_MINI_APPSECRET ?? "",
  };
}

function toE164(countryCode: string, purePhone: string): string {
  const cc = countryCode.startsWith("+") ? countryCode : `+${countryCode}`;
  return `${cc}${purePhone}`;
}

export async function getMiniProgramAccessToken(
  deps: { fetchImpl?: typeof fetch } = {},
): Promise<string> {
  const { appid, secret } = readMiniConfig();
  if (!appid || !secret) {
    throw new WechatMiniPhoneError("WECHAT_MINI_APPID/APPSECRET missing", -100, null);
  }

  if (mem && Date.now() < mem.expiresAt - SAFETY_BUFFER_MS) {
    return mem.value;
  }

  const f = deps.fetchImpl ?? fetch;
  const url = `https://api.weixin.qq.com/cgi-bin/token?grant_type=client_credential&appid=${appid}&secret=${secret}`;
  const res = await f(url);
  if (!res.ok) throw new WechatMiniPhoneError(`token http ${res.status}`, -102, null);
  const json = (await res.json()) as {
    access_token?: string;
    expires_in?: number;
    errcode?: number;
    errmsg?: string;
  };
  if (json.errcode && json.errcode !== 0) {
    throw new WechatMiniPhoneError(
      `token ${json.errcode}: ${json.errmsg ?? "unknown"}`,
      json.errcode,
      json,
    );
  }
  if (!json.access_token || !json.expires_in) {
    throw new WechatMiniPhoneError("token missing access_token", -103, json);
  }

  mem = {
    value: json.access_token,
    expiresAt: Date.now() + json.expires_in * 1000,
  };
  return mem.value;
}

export interface MiniPhoneResult {
  phoneE164: string;
  purePhoneNumber: string;
  countryCode: string;
}

/** getPhoneNumber 组件返回的 code → E.164 手机号 */
export async function getPhoneFromMiniCode(
  code: string,
  deps: { fetchImpl?: typeof fetch } = {},
): Promise<MiniPhoneResult> {
  if (!code) throw new WechatMiniPhoneError("empty code", 40029, null);

  const accessToken = await getMiniProgramAccessToken(deps);
  const f = deps.fetchImpl ?? fetch;
  const url = `https://api.weixin.qq.com/wxa/business/getuserphonenumber?access_token=${accessToken}`;
  const res = await f(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ code }),
  });
  if (!res.ok) throw new WechatMiniPhoneError(`phone http ${res.status}`, -104, null);

  const json = (await res.json()) as {
    errcode?: number;
    errmsg?: string;
    phone_info?: {
      purePhoneNumber?: string;
      phoneNumber?: string;
      countryCode?: string;
    };
  };

  if (json.errcode && json.errcode !== 0) {
    throw new WechatMiniPhoneError(
      `getuserphonenumber ${json.errcode}: ${json.errmsg ?? "unknown"}`,
      json.errcode,
      json,
    );
  }

  const info = json.phone_info;
  const pure = info?.purePhoneNumber ?? info?.phoneNumber ?? "";
  const countryCode = info?.countryCode ?? "86";
  if (!pure) {
    throw new WechatMiniPhoneError("missing phone_info", -105, json);
  }

  return {
    phoneE164: toE164(countryCode, pure),
    purePhoneNumber: pure,
    countryCode,
  };
}

/** 测试用：清空进程内 token 缓存 */
export function __resetMiniTokenCacheForTests(): void {
  mem = null;
}
