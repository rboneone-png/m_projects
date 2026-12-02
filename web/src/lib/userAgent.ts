/** 把 User-Agent 簡化成「Chrome · Windows」這種人看得懂的字；認不出來就是「未知裝置」 */
export function describeUserAgent(ua: string | null | undefined): string {
  if (!ua) return "未知裝置";
  const browser = /Edg(e|A|iOS)?\//.test(ua) ? "Edge" : /OPR\/|Opera/.test(ua) ? "Opera" : /Firefox\/|FxiOS/.test(ua) ? "Firefox" : /Chrome\/|CriOS/.test(ua) ? "Chrome" : /Safari\//.test(ua) ? "Safari" : null;
  const os = /iPhone/.test(ua) ? "iPhone" : /iPad/.test(ua) ? "iPad" : /Android/.test(ua) ? "Android" : /Windows/.test(ua) ? "Windows" : /Mac OS X|Macintosh/.test(ua) ? "macOS" : /CrOS/.test(ua) ? "ChromeOS" : /Linux/.test(ua) ? "Linux" : null;
  if (!browser && !os) return "未知裝置";
  return [browser, os].filter(Boolean).join(" · ");
}
