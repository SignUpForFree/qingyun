/**
 * miniprogram-ci 上传（独立 npm 包，规避 pnpm  hoist 问题）
 */
import dns from "node:dns";
import ci from "miniprogram-ci";
import path from "node:path";
import { fileURLToPath } from "node:url";

dns.setDefaultResultOrder("ipv4first");

const root = process.env.ROOT ?? path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

const appid = process.env.APPID;
const uploadKey = process.env.UPLOAD_KEY;
const projectPath = process.env.OUT ?? path.join(root, "dist/miniprogram-prod");
const version = process.env.VERSION ?? "0.0.1";
const desc = process.env.DESC ?? "upload";

if (!appid || !uploadKey) {
  console.error("[upload-miniprogram] 缺少 APPID / UPLOAD_KEY");
  process.exit(1);
}

const project = new ci.Project({
  appid,
  type: "miniProgram",
  projectPath,
  privateKeyPath: uploadKey,
  ignores: ["node_modules/**/*"],
});

await ci.upload({
  project,
  version,
  desc,
  setting: {
    es6: true,
    es7: true,
    minify: true,
    minifyJS: true,
    minifyWXML: true,
    minifyWXSS: true,
    autoPrefixWXSS: true,
  },
  onProgressUpdate: (p) => {
    if (p && typeof p.progress === "number") {
      process.stdout.write(`\r  upload ${Math.round(p.progress)}%   `);
    }
  },
}).catch((err) => {
  const msg = String(err?.message ?? err);
  if (msg.includes("invalid ip") || msg.includes("-10008")) {
    console.error("\n[upload-miniprogram] 微信 IP 白名单未包含当前出口 IP。");
    console.error("  请到 微信公众平台 → 开发管理 → 开发设置 → IP 白名单 添加报错里的 IP。");
    console.error("  若仅有 IPv4，可关闭本机 IPv6 或同时添加 IPv6 地址。");
  }
  throw err;
});

console.log("\n[upload-miniprogram] done");
