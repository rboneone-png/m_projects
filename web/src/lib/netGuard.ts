import net from "node:net";

/** 內網、本機、保留位址（外部 Webhook 不准連到這些地方，避免被拿來探測內網） */
export function isPrivateIp(ip: string): boolean {
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split(".").map(Number);
    return (
      a === 0 || a === 10 || a === 127 || a >= 224 ||
      (a === 100 && b >= 64 && b <= 127) || // CGNAT（Tailscale 也在這）
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 192 && b === 0) ||
      (a === 198 && (b === 18 || b === 19))
    );
  }
  if (net.isIPv6(ip)) {
    const v = ip.toLowerCase();
    const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(v);
    if (mapped) return isPrivateIp(mapped[1]);
    return v === "::" || v === "::1" || /^f[cd]/.test(v) || /^fe[89ab]/.test(v) || v.startsWith("ff");
  }
  return true; // 不是合法 IP 一律當作不安全
}

export type UrlCheck = { ok: true; url: URL } | { ok: false; error: string };

/**
 * 檢查使用者填的 Webhook 網址（不含 DNS 解析）：
 * 只接受 https、預設連接埠、沒有帳密、不是內網位址。allowPrivate 只給測試用（允許 http 與本機）。
 */
export function checkWebhookUrl(raw: string, allowPrivate = false): UrlCheck {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return { ok: false, error: "網址格式不正確" };
  }
  if (raw.length > 600) return { ok: false, error: "網址太長" };
  if (!allowPrivate) {
    if (url.protocol !== "https:") return { ok: false, error: "網址必須是 https 開頭" };
    if (url.port) return { ok: false, error: "不支援自訂連接埠" };
    const host = url.hostname.replace(/^\[|\]$/g, "");
    if (net.isIP(host) ? isPrivateIp(host) : !host.includes(".") || /\.(local|localhost|internal|lan|home|corp)$/i.test(host))
      return { ok: false, error: "不能使用內網或本機位址" };
  } else if (!/^https?:$/.test(url.protocol)) {
    return { ok: false, error: "網址必須是 http 或 https" };
  }
  if (url.username || url.password) return { ok: false, error: "網址不能包含帳號密碼" };
  return { ok: true, url };
}

const KIND_RULES: Record<string, { hosts: RegExp; path: RegExp; hint: string }> = {
  discord: { hosts: /^(discord|discordapp)\.com$/i, path: /^\/api\/webhooks\//, hint: "Discord Webhook 網址應該是 https://discord.com/api/webhooks/…" },
  slack: { hosts: /^hooks\.slack\.com$/i, path: /^\/services\//, hint: "Slack Webhook 網址應該是 https://hooks.slack.com/services/…" },
};

/** Discord、Slack 的網址一定長得固定的樣子，不符合就是填錯（或想連到別的地方）；其他種類回 null（不限制） */
export const kindUrlError = (kind: string, url: URL): string | null => {
  const r = KIND_RULES[kind];
  return r && !(r.hosts.test(url.hostname) && r.path.test(url.pathname)) ? r.hint : null;
};
