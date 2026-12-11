import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { expect, test } from "@playwright/test";
import { APP, api, createUser, db, loginCookie } from "./helpers";

const UPLOADS = path.resolve("e2e/.tmp/uploads");
/** 產生一張真的 1×1 PNG */
function makePng() {
  const chunk = (type: string, data: Buffer) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    const td = Buffer.concat([Buffer.from(type, "latin1"), data]);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(zlib.crc32(td));
    return Buffer.concat([len, td, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(1, 0);
  ihdr.writeUInt32BE(1, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", zlib.deflateSync(Buffer.from([0, 255, 0, 0, 255]))),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}
const PNG = makePng();

async function setup() {
  const [owner, editor, viewer, outsider] = await Promise.all([
    createUser({ name: "老闆" }),
    createUser({ name: "Eddie" }),
    createUser({ name: "Vivi" }),
    createUser({ name: "路人" }),
  ]);
  const project = await db.project.create({
    data: {
      name: "附件專案",
      members: { create: [{ userId: owner.id, role: "owner" }, { userId: editor.id, role: "editor" }, { userId: viewer.id, role: "viewer" }] },
    },
  });
  const [o, e, v, x] = await Promise.all([owner, editor, viewer, outsider].map((u) => loginCookie(u.email)));
  const T = (await api("POST", "/api/tasks", { cookie: e, body: { projectId: project.id, title: "附件任務" } })).body.id as string;
  return { owner, editor, viewer, P: project.id, T, o, e, v, x };
}

async function upload(cookie: string, taskId: string, name: string, data: Buffer | string, type = "application/octet-stream") {
  const form = new FormData();
  form.append("file", new Blob([typeof data === "string" ? data : new Uint8Array(data)], { type }), name);
  const res = await fetch(`${APP}/api/tasks/${taskId}/attachments`, { method: "POST", headers: { cookie }, body: form });
  return { status: res.status, body: await res.json() };
}
const download = (cookie: string, id: string, inline = false) =>
  fetch(`${APP}/api/attachments/${id}${inline ? "?inline=1" : ""}`, { headers: { cookie } });
const fileOf = async (id: string) => path.join(UPLOADS, (await db.attachment.findUniqueOrThrow({ where: { id } })).storageKey);

test.describe("附件 API", () => {
  test("上傳、下載內容一致、檔名編碼、活動紀錄；檢視者也能上傳", async () => {
    const s = await setup();
    const r = await upload(s.v, s.T, "會議紀錄 \"v2\".txt", "第一行\n第二行", "text/plain");
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ filename: "會議紀錄 \"v2\".txt", mimeType: "text/plain", size: Buffer.byteLength("第一行\n第二行") });
    expect(existsSync(await fileOf(r.body.id))).toBe(true);

    const d = await download(s.e, r.body.id);
    expect(d.status).toBe(200);
    expect(await d.text()).toBe("第一行\n第二行");
    expect(d.headers.get("content-type")).toBe("application/octet-stream"); // 非圖片一律下載
    expect(d.headers.get("content-disposition")).toBe(
      `attachment; filename="____ _v2_.txt"; filename*=UTF-8''${encodeURIComponent("會議紀錄 \"v2\".txt")}`,
    );
    expect(d.headers.get("x-content-type-options")).toBe("nosniff");
    expect(d.headers.get("content-security-policy")).toContain("sandbox");

    const act = await db.taskActivity.findFirstOrThrow({ where: { taskId: s.T, field: "attachment" } });
    expect(act.toValue).toBe("上傳附件「會議紀錄 \"v2\".txt」");
    const detail = (await api("GET", `/api/tasks/${s.T}`, { cookie: s.v })).body;
    expect(detail.attachments.map((a: { filename: string }) => a.filename)).toEqual(["會議紀錄 \"v2\".txt"]);
  });

  test("圖片依實際內容判斷：真 PNG 可預覽；SVG／假冒成圖片的 HTML 一律下載", async () => {
    const s = await setup();
    const png = await upload(s.e, s.T, "pic.png", PNG, "application/octet-stream");
    expect(png.body.mimeType).toBe("image/png");
    const inline = await download(s.e, png.body.id, true);
    expect(inline.headers.get("content-type")).toBe("image/png");
    expect(inline.headers.get("content-disposition")).toMatch(/^inline;/);
    expect(Buffer.from(await inline.arrayBuffer()).equals(PNG)).toBe(true);

    const svg = await upload(s.e, s.T, "x.svg", '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>', "image/svg+xml");
    const fake = await upload(s.e, s.T, "fake.png", "<html><script>alert(1)</script></html>", "image/png");
    expect(fake.body.mimeType).toBe("application/octet-stream"); // 宣稱是 PNG 但內容不是
    expect(svg.body.mimeType).toBe("image/svg+xml");
    for (const id of [svg.body.id, fake.body.id]) {
      const d = await download(s.e, id, true);
      expect(d.headers.get("content-type")).toBe("application/octet-stream");
      expect(d.headers.get("content-disposition")).toMatch(/^attachment;/);
    }
  });

  test("驗證：空檔、超過大小上限（413）、缺少檔案；檔名去掉路徑與控制字元", async () => {
    const s = await setup();
    expect((await upload(s.e, s.T, "empty.txt", "")).status).toBe(400);
    const big = await upload(s.e, s.T, "big.bin", Buffer.alloc(1024 * 1024 + 1));
    expect(big.status).toBe(413);
    expect(big.body.error).toBe("檔案太大，上限 1 MB");
    expect(await db.attachment.count({ where: { taskId: s.T } })).toBe(0);

    const noFile = await fetch(`${APP}/api/tasks/${s.T}/attachments`, { method: "POST", headers: { cookie: s.e }, body: new FormData() });
    expect(noFile.status).toBe(400);
    const notMultipart = await api("POST", `/api/tasks/${s.T}/attachments`, { cookie: s.e, body: { file: "x" } });
    expect(notMultipart.status).toBe(400);

    const r = await upload(s.e, s.T, "../../etc/pass\u0000wd\n.txt", "x");
    expect(r.body.filename).toBe("passwd.txt");
    expect((await fileOf(r.body.id)).startsWith(UPLOADS + path.sep)).toBe(true);
  });

  test("權限：非成員 404；刪除只能本人或擁有者；未登入 401", async () => {
    const s = await setup();
    const mine = (await upload(s.v, s.T, "viewer.txt", "v")).body.id as string;
    const eddie = (await upload(s.e, s.T, "eddie.txt", "e")).body.id as string;

    expect((await upload(s.x, s.T, "x.txt", "x")).status).toBe(404);
    expect((await download(s.x, mine)).status).toBe(404);
    expect((await api("DELETE", `/api/attachments/${mine}`, { cookie: s.x })).status).toBe(404);
    expect((await fetch(`${APP}/api/attachments/${mine}`)).status).toBe(401);
    expect((await download(s.e, "nope")).status).toBe(404);

    expect((await api("DELETE", `/api/attachments/${eddie}`, { cookie: s.v })).status).toBe(403); // 別人的
    const path1 = await fileOf(mine);
    expect((await api("DELETE", `/api/attachments/${mine}`, { cookie: s.v })).status).toBe(200); // 自己的
    expect(existsSync(path1)).toBe(false);
    expect((await api("DELETE", `/api/attachments/${eddie}`, { cookie: s.o })).status).toBe(200); // 擁有者
    expect(await db.taskActivity.count({ where: { taskId: s.T, field: "attachment", toValue: { startsWith: "刪除附件" } } })).toBe(2);
  });

  test("刪除任務或專案時，附件檔案一併清除", async () => {
    const s = await setup();
    const a = (await upload(s.e, s.T, "a.txt", "a")).body.id as string;
    const fa = await fileOf(a);
    await api("DELETE", `/api/tasks/${s.T}`, { cookie: s.e });
    expect(existsSync(fa)).toBe(false);
    expect(await db.attachment.count({ where: { id: a } })).toBe(0);

    const T2 = (await api("POST", "/api/tasks", { cookie: s.e, body: { projectId: s.P, title: "第二個" } })).body.id as string;
    const b = (await upload(s.e, T2, "b.txt", "b")).body.id as string;
    const fb = await fileOf(b);
    expect((await api("DELETE", `/api/projects/${s.P}`, { cookie: s.o })).status).toBe(200);
    expect(existsSync(fb)).toBe(false);
  });
});

test("瀏覽器：上傳多個檔案、顯示縮圖與大小、看板顯示數量、刪除", async ({ page }) => {
  const s = await setup();
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("dialog", (d) => void d.accept());
  await page.context().addCookies([{ name: "session", value: s.e.split("=")[1], url: APP }]);
  await page.goto(`/projects/${s.P}/tasks/${s.T}`);
  await expect(page.getByText("沒有附件，可以把檔案拖曳到這裡")).toBeVisible(); // 後面還有「或按 Ctrl+V 貼上」

  await page.getByLabel("選擇檔案").setInputFiles([
    { name: "設計稿.png", mimeType: "image/png", buffer: PNG },
    { name: "spec-v1.txt", mimeType: "text/plain", buffer: Buffer.from("hello") },
    { name: "太大.bin", mimeType: "application/octet-stream", buffer: Buffer.alloc(1024 * 1024 + 1) },
  ]);
  const rows = page.getByTestId("attachment");
  await expect(rows).toHaveCount(2);
  await expect(page.getByText("太大.bin：檔案太大，上限 1 MB")).toBeVisible();
  await expect(rows.nth(0).getByRole("img", { name: "設計稿.png" })).toBeVisible();
  await expect.poll(() => rows.nth(0).getByRole("img").evaluate((img: HTMLImageElement) => img.naturalWidth)).toBe(1);
  await expect(rows.nth(1)).toContainText("spec-v1.txt");
  await expect(rows.nth(1)).toContainText("5 B · Eddie");
  await expect(page.getByText("上傳附件「spec-v1.txt」")).toBeVisible(); // 活動紀錄

  // 註：這個測試環境的無頭 Chromium 遇到非 ASCII 檔名一律存成 "download"，所以這裡用英文檔名；
  // 中文檔名的標頭（filename*=UTF-8''…）在 API 測試裡檢查
  const dl = page.waitForEvent("download");
  await rows.nth(1).getByRole("link", { name: "spec-v1.txt" }).click();
  const file = await dl;
  expect(file.suggestedFilename()).toBe("spec-v1.txt");
  expect(readFileSync((await file.path())!, "utf8")).toBe("hello");

  await page.goto(`/projects/${s.P}`);
  await expect(page.getByTitle("附件數")).toHaveText("📎 2");

  await page.goto(`/projects/${s.P}/tasks/${s.T}`);
  await page.getByRole("button", { name: "刪除附件「spec-v1.txt」" }).click();
  await expect(rows).toHaveCount(1);
  expect(errors).toEqual([]);
});

test("瀏覽器：Ctrl+V 貼上截圖／檔案會上傳成附件；在留言框貼文字不會被攔截", async ({ page }) => {
  const s = await setup();
  await page.context().addCookies([{ name: "session", value: s.e.split("=")[1], url: APP }]);
  await page.goto(`/projects/${s.P}/tasks/${s.T}`);
  await expect(page.getByText("按 Ctrl+V 貼上")).toBeVisible();
  const paste = (target: string) =>
    page.evaluate(
      ({ b64, target }) => {
        const bin = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
        const dt = new DataTransfer();
        dt.items.add(new File([bin], "image.png", { type: "image/png" }));
        const el = (target === "body" ? document.body : document.querySelector(target)) as HTMLElement;
        el.dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true }));
      },
      { b64: PNG.toString("base64"), target },
    );

  // 在文字框裡貼：不攔截（那裡是貼文字），不會產生附件
  const box = page.locator("textarea").first();
  if (await box.count()) {
    await paste("textarea");
    await page.waitForTimeout(500);
    await expect(page.getByTestId("attachment")).toHaveCount(0);
  }
  // 在頁面空白處貼：上傳成附件
  await paste("body");
  await expect(page.getByTestId("attachment")).toHaveCount(1);
  await expect(page.getByTestId("attachment").first().getByRole("img", { name: "image.png" })).toBeVisible();
  expect(await db.attachment.count({ where: { taskId: s.T, filename: "image.png" } })).toBe(1);
});
