#!/usr/bin/env node
/**
 * 将 @qingyun/content-safety 打成小程序可用的 CommonJS bundle
 * 输出：miniprogram/utils/content-safety.js
 */
import * as esbuild from "esbuild";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, "..");
const entry = path.join(root, "packages/content-safety/src/miniprogram-entry.ts");
const outfile = path.join(root, "miniprogram/utils/content-safety.js");

await esbuild.build({
  entryPoints: [entry],
  bundle: true,
  platform: "browser",
  format: "cjs",
  outfile,
  target: ["es2018"],
  logLevel: "info",
});

console.log("✓ bundled → miniprogram/utils/content-safety.js");
