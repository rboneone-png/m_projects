import "server-only";
import { appendFile } from "node:fs/promises";
import nodemailer, { type Transporter } from "nodemailer";

export type Mail = { to: string; subject: string; text: string };

let transporter: Transporter | undefined;

/**
 * 寄信。設定 SMTP_URL（例如 smtps://user:pass@smtp.example.com:465）就用 SMTP 寄出；
 * 開發環境沒設定時把信件內容印在終端機，方便本機測試。
 */
export async function sendMail(mail: Mail) {
  const url = process.env.SMTP_URL;
  if (url) {
    transporter ??= nodemailer.createTransport(url);
    await transporter.sendMail({ from: process.env.MAIL_FROM || "M Projects <no-reply@localhost>", ...mail });
    return;
  }
  // 測試用：把信件以 JSON 一行一封寫進檔案，E2E 測試從這裡取得信中連結
  if (process.env.MAIL_DEV_OUTBOX) {
    await appendFile(process.env.MAIL_DEV_OUTBOX, JSON.stringify({ ...mail, at: Date.now() }) + "\n");
    return;
  }
  if (process.env.NODE_ENV === "production" && !process.env.MAIL_DEV_LOG) {
    // 正式環境不要把含 token 的連結印進 log
    console.error(`[mail] 未設定 SMTP_URL，無法寄信給 ${mail.to}：${mail.subject}`);
    return;
  }
  console.log(`[dev mail] To: ${mail.to}\nSubject: ${mail.subject}\n\n${mail.text}\n[/dev mail]`);
}

/** 背景寄信：不讓回應時間透露「有沒有寄信」（也就是帳號是否存在） */
export function sendMailInBackground(mail: Mail) {
  void sendMail(mail).catch((e) => console.error("[mail] 寄信失敗", e));
}

/**
 * 信件連結的網址一律用 APP_URL，不能用請求的 Host 標頭：
 * 否則攻擊者可以偽造 Host，讓重設密碼信裡的連結指向他的網站、偷走 token。
 */
export function appUrl(path: string) {
  const base = process.env.APP_URL || (process.env.NODE_ENV === "production" ? undefined : "http://localhost:3000");
  if (!base) throw new Error("正式環境必須設定 APP_URL");
  return new URL(path, base).toString();
}
