import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("server-only", () => ({}));

import {
  getPhoneFromMiniCode,
  __resetMiniTokenCacheForTests,
  WechatMiniPhoneError,
} from "./mini-phone";

describe("getPhoneFromMiniCode", () => {
  beforeEach(() => {
    __resetMiniTokenCacheForTests();
    process.env.WECHAT_MINI_APPID = "wx-mini-test";
    process.env.WECHAT_MINI_APPSECRET = "secret-mini";
  });

  it("returns E.164 phone from WeChat code", async () => {
    const fetchImpl = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes("cgi-bin/token")) {
        return Response.json({ access_token: "AT-1", expires_in: 7200 });
      }
      if (url.includes("getuserphonenumber")) {
        expect(init?.method).toBe("POST");
        const body = JSON.parse(String(init?.body));
        expect(body.code).toBe("phone-code-1");
        return Response.json({
          errcode: 0,
          phone_info: { purePhoneNumber: "13800138000", countryCode: "86" },
        });
      }
      throw new Error(`unexpected ${url}`);
    });

    const result = await getPhoneFromMiniCode("phone-code-1", { fetchImpl });
    expect(result.phoneE164).toBe("+8613800138000");
  });

  it("throws WechatMiniPhoneError on invalid code", async () => {
    const fetchImpl = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("cgi-bin/token")) {
        return Response.json({ access_token: "AT-1", expires_in: 7200 });
      }
      return Response.json({ errcode: 40029, errmsg: "invalid code" });
    });

    await expect(getPhoneFromMiniCode("bad", { fetchImpl })).rejects.toBeInstanceOf(
      WechatMiniPhoneError,
    );
  });
});
