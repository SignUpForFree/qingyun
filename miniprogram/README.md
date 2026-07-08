# `miniprogram/` — 福小运 微信小程序（webview 套壳 H5）

> 当前架构：小程序只做「登录身份 + getPhoneNumber 原生授权」的壳，业务功能全部是
> `<web-view>` 内嵌的 H5（即本仓库根目录的 Next.js 应用）。不是原生 tab 应用。

## 目录结构

```
miniprogram/
├── app.js / app.json / app.wxss / sitemap.json
├── project.config.json     # 把 appid 换成自己小程序 AppID
├── utils/
│   ├── api.js              # wx.request 封装（自动带 Bearer JWT + 401 自愈）
│   ├── auth.js             # 登出态 / globalData 清理
│   ├── h5.js               # 拼 /mp/bridge 桥接 URL、openH5 跳转
│   ├── session.js          # enterApp：登录后决定去 onboarding 还是首页
│   └── phone-wechat.js     # getPhoneNumber code 换手机号绑定/登录
└── pages/
    ├── launch/             # 冷启动首屏：决定"老用户直接进"还是"去 H5 登录"
    ├── web/                # 唯一承载 H5 的 web-view 壳（所有业务页面都走这里）
    └── phone/bind          # 原生页：调起微信 getPhoneNumber（web-view 内无法直接调）
```

`pages/web/index` 是全小程序**唯一**的 web-view 容器；H5 侧路由（首页/聊天/我的/占卜等）
全部通过 `openH5(path)` 改写 `path` query 参数在同一个原生页面里加载，不额外建原生页面。

## 前置条件

1. 在微信开放平台 / 公众平台注册小程序，拿到：
   - `WECHAT_MINI_APPID`：小程序 AppID
   - `WECHAT_MINI_APPSECRET`：小程序 AppSecret
2. 把这两个 env 配到后端 `.env.prod`（或 dev `.env.local`），让 `app/api/auth/wechat-mini/route.ts` 能调 `code2Session`。
3. 后端 H5 需开启 `SESSION_SECRET`（用来签 JWT；同 cookie 加密 key）。
4. 把 `project.config.json` 的 `appid` 替换成自己的小程序 AppID。
5. 修改 `app.js` `globalData.baseUrl` 指向你的后端域名（**必须 https**，且要在小程序
   管理后台「开发 → 开发设置 → 业务域名」配置校验文件，见仓库 `public/` 下的
   `xxxxx.txt` 校验文件，需保证能通过 `https://<baseUrl>/<文件名>` 访问到）。
6. H5 侧要能用 `wx.miniProgram.*` 跳原生页 / reLaunch，必须先加载微信 JSSDK
   （`app/layout.tsx` 已按请求 UA 是否含 `MicroMessenger` 条件注入
   `https://res.wx.qq.com/open/js/jweixin-1.6.0.js`，且要等 `WeixinJSBridgeReady`
   才可调用，见 `packages/core/lib/auth/mp-webview.ts` 的 `whenWxBridgeReady`）。
   **判断"是否处于小程序 webview"本身不依赖这个脚本**——用的是 UA 里
   `miniProgram` 字样的同步探测（`isMiniProgramWebView`），避免脚本加载完成前
   的时序窗口把小程序内的 H5 误判成普通浏览器。

## 登录数据流

```mermaid
sequenceDiagram
  participant MP as 小程序原生层 (app.js)
  participant Web as pages/web (web-view 壳)
  participant H5 as H5 /mp/bridge · /mp/login
  participant Be as 后端 /api/auth/*

  MP->>MP: wx.login() → jsCode
  MP->>Be: POST /api/auth/wechat-mini { code }
  Be->>Be: code2Session + wechatMiniLogin（unionid 优先合并 H5 老账号）
  Be-->>MP: { uid, jwt, isNew }（缓存进 globalData + wx.setStorageSync）
  MP->>Web: reLaunch /pages/web/index，src = /mp/bridge?t=<jwt>&to=<path>
  Web->>H5: <web-view> 加载 /mp/bridge
  H5->>H5: sessionStorage 存 jwt（供后续 apiFetch 走 Authorization: Bearer）
  H5->>Be: POST /api/auth/mini-bridge { token } → 换 qy_uid Cookie
  alt token 有效
    H5->>H5: window.location.replace(to)
  else token 失效（401）
    H5->>MP: forceMiniRelogin() → reLaunch ?expired=1
    MP->>MP: 清空 globalData.jwt，重新走一次 wx.login
  end
```

未绑手机号时，H5 的 `/mp/login`（`MiniProgramLoginPanel`）会用
`wx.miniProgram.navigateTo` 跳到原生 `pages/phone/bind`，用
`<button open-type="getPhoneNumber">` 拿到微信侧手机号授权 code，
`POST /api/me/phone/wechat` 完成绑定/登录（已注册手机号会合并账号并换发新 JWT）。

## 与 H5 共用账号

`code2Session` 返回的 `unionid` 在"小程序 + 公众号同时绑定到同一开放平台"时会出现。后端按 `unionid` 优先匹配 wechatBind，能让 H5 时期注册的同一微信用户**直接复用**老账号（不会再新建）。

## 后续 TODO

| 项 | 说明 |
|---|---|
| 推送通知 | 接 `subscribeMessage`，用现有 `wechat-tpl` env 模板 |
| 离线/弱网 | `pages/launch` 目前对彻底断网场景只是乐观放行到 web-view，由 web-view 自己的 `binderror` 兜底提示 |

## 上传发布

用微信开发者工具打开本目录（注意把 `app.js` 里的 baseUrl 改成生产域名），点"上传" → 微信公众平台审核 → 提交体验版 / 正式版。也可用 `scripts/upload-miniprogram.sh` + `scripts/miniprogram-upload/upload.mjs` 自动化上传。
