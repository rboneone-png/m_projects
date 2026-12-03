// 把 O 型環設計工具（rboneone-png/Orings 的 web/oring-designer.html）同步進平台。
// 用法：node scripts/sync-oring.mjs <oring-designer.html 路徑> [icon.svg 路徑]
// 產生 src/lib/tools/oringHtml.ts，由 /tools/oring/app 在確認登入後回傳。
import fs from "node:fs";
import path from "node:path";

const [src, iconSrc] = process.argv.slice(2);
if (!src) {
  console.error("用法：node scripts/sync-oring.mjs <oring-designer.html> [icon.svg]");
  process.exit(1);
}
let html = fs.readFileSync(src, "utf8");
if (!html.includes("/*CORE-START*/")) throw new Error("看起來不是 oring-designer.html");
// 單檔版本沒有 doctype／head，補上完整文件結構
if (!/^<!doctype/i.test(html.trimStart())) {
  html = `<!doctype html><html lang="zh-Hant"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">\n<style>[hidden]{display:none!important}body{margin:0;font-size:14px}</style></head><body>\n${html}\n</body></html>\n`;
}
// favicon 改成內嵌，不需另外提供檔案
const iconPath = iconSrc ?? path.join(path.dirname(src), "icon.svg");
if (fs.existsSync(iconPath)) {
  const uri = "data:image/svg+xml;base64," + fs.readFileSync(iconPath).toString("base64");
  html = html.replace('href="icon.svg"', `href="${uri}"`);
}
const out = path.resolve(import.meta.dirname, "../src/lib/tools/oringHtml.ts");
fs.writeFileSync(
  out,
  "// 自動產生，請勿手動修改：node scripts/sync-oring.mjs <oring-designer.html>\n" +
    "// 來源：https://github.com/rboneone-png/Orings（web/oring-designer.html）\n" +
    `export const ORING_HTML = ${JSON.stringify(html)};\n`,
);
console.log(`已寫入 ${path.relative(process.cwd(), out)}（${(html.length / 1024).toFixed(0)} KB）`);
