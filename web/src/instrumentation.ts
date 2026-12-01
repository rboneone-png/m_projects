/**
 * 伺服器啟動時執行。Node.js 專用的程式放在 instrumentation-node.ts，
 * 用 NEXT_RUNTIME 判斷才不會被打包進 Edge runtime。
 */
export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    await import("./instrumentation-node");
  }
}
