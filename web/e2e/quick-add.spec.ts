import { expect, test } from "@playwright/test";
import { APP, api, createUser, db, loginCookie } from "./helpers";
import { parseDateWord, parseQuickAdd } from "../src/lib/quickAdd";

const members = [{ id: "u1", name: "小明" }, { id: "u2", name: "小華" }, { id: "u3", name: "Amy" }];
const labels = [{ id: "l1", name: "前端" }, { id: "l2", name: "Bug" }];
const ctx = { members, labels, today: "2027-03-03" }; // 2027-03-03 是星期三

test.describe("快速新增語法（純函式）", () => {
  test("日期詞", () => {
    expect(parseDateWord("今天", "2027-03-03")).toBe("2027-03-03");
    expect(parseDateWord("明天", "2027-03-03")).toBe("2027-03-04");
    expect(parseDateWord("後天", "2027-03-03")).toBe("2027-03-05");
    expect(parseDateWord("週五", "2027-03-03")).toBe("2027-03-05"); // 本週五
    expect(parseDateWord("週三", "2027-03-03")).toBe("2027-03-10"); // 今天就是週三 → 下一個
    expect(parseDateWord("週一", "2027-03-03")).toBe("2027-03-08");
    expect(parseDateWord("下週五", "2027-03-03")).toBe("2027-03-12");
    expect(parseDateWord("下週一", "2027-03-03")).toBe("2027-03-08");
    expect(parseDateWord("下週日", "2027-03-03")).toBe("2027-03-14");
    expect(parseDateWord("下週一", "2027-03-07")).toBe("2027-03-08"); // 週日說「下週一」＝明天
    expect(parseDateWord("12/25", "2027-03-03")).toBe("2027-12-25");
    expect(parseDateWord("1/5", "2027-03-03")).toBe("2028-01-05"); // 已經過了 → 明年
    expect(parseDateWord("3/3", "2027-03-03")).toBe("2027-03-03");
    expect(parseDateWord("2/30", "2027-03-03")).toBeNull();
    expect(parseDateWord("2027-4-5", "2027-03-03")).toBe("2027-04-05");
    expect(parseDateWord("2027-02-30", "2027-03-03")).toBeNull();
    expect(parseDateWord("明天會議", "2027-03-03")).toBeNull();
  });

  test("拆解：優先級、負責人、標籤、日期；其餘留在標題", () => {
    expect(parseQuickAdd("寫週報 !高 @小明 #前端 #Bug 明天", ctx)).toEqual({ title: "寫週報", priority: "high", assigneeId: "u1", labelIds: ["l1", "l2"], dueDate: "2027-03-04" });
    expect(parseQuickAdd("fix login !LOW @am 12/25", ctx)).toMatchObject({ title: "fix login", priority: "low", assigneeId: "u3", dueDate: "2027-12-25" });
    expect(parseQuickAdd("普通任務", ctx)).toEqual({ title: "普通任務", labelIds: [] });
  });

  test("對不上的詞原樣留在標題，不誤傷", () => {
    expect(parseQuickAdd("找 @路人 討論 #沒這標籤 !急", ctx).title).toBe("找 @路人 討論 #沒這標籤 !急");
    expect(parseQuickAdd("找 @小 開會", ctx).title).toBe("找 @小 開會"); // 小明、小華都符合 → 不確定就不指派
    expect(parseQuickAdd("找 @小 開會", ctx).assigneeId).toBeUndefined();
    expect(parseQuickAdd("明天會議 @", ctx)).toEqual({ title: "明天會議 @", labelIds: [] });
    expect(parseQuickAdd("A !高 !低 明天 後天", ctx)).toMatchObject({ title: "A !低 後天", priority: "high", dueDate: "2027-03-04" }); // 只取第一個
    expect(parseQuickAdd("!高 明天", ctx)).toEqual({ title: "!高 明天", labelIds: [] }); // 全是條件 → 當標題
    expect(parseQuickAdd("x #前端 #前端", { ...ctx }).labelIds).toEqual(["l1"]);
    expect(parseQuickAdd("x #前端 #Bug", { ...ctx, maxLabels: 1 })).toMatchObject({ labelIds: ["l1"], title: "x #Bug" });
  });
});

test("API：quick 模式會套用條件；沒給 quick 時標題原樣（API／MCP 不受影響）", async () => {
  const [owner, mate] = await Promise.all([createUser({ name: "老闆" }), createUser({ name: "阿快" })]);
  const p = await db.project.create({ data: { name: "快速新增", members: { create: [{ userId: owner.id, role: "owner" }, { userId: mate.id, role: "editor" }] } } });
  await db.label.create({ data: { projectId: p.id, name: "緊急" } });
  const c = await loginCookie(owner.email);

  const plain = await api("POST", "/api/tasks", { cookie: c, body: { projectId: p.id, title: "原樣 !高 @阿快" } });
  expect(plain.body).toMatchObject({ title: "原樣 !高 @阿快", priority: "medium", assigneeId: null });

  const q = await api("POST", "/api/tasks", { cookie: c, body: { projectId: p.id, title: "發版 !高 @阿快 #緊急 2099-01-02", quick: true } });
  expect(q.status).toBe(200);
  const t = await db.task.findUniqueOrThrow({ where: { id: q.body.id }, include: { labels: { include: { label: true } } } });
  expect(t).toMatchObject({ title: "發版", priority: "high", assigneeId: mate.id });
  expect(t.dueDate?.toISOString().slice(0, 10)).toBe("2099-01-02");
  expect(t.labels.map((l) => l.label.name)).toEqual(["緊急"]);
  expect(await db.notification.count({ where: { userId: mate.id, type: "assigned" } })).toBe(1);
});

test("瀏覽器：新增欄輸入語法 → 卡片出現對應標籤與負責人", async ({ page }) => {
  const [owner, mate] = await Promise.all([createUser({ name: "老闆" }), createUser({ name: "阿快" })]);
  const p = await db.project.create({ data: { name: "快速新增 UI", members: { create: [{ userId: owner.id, role: "owner" }, { userId: mate.id, role: "editor" }] } } });
  await page.context().addCookies([{ name: "session", value: (await loginCookie(owner.email)).split("=")[1], url: APP }]);
  await page.goto(`/projects/${p.id}`);
  await page.getByPlaceholder("新增任務").fill("收尾 !高 @阿快");
  await page.getByRole("button", { name: "新增", exact: true }).click();
  await expect.poll(() => db.task.findFirst({ where: { projectId: p.id, title: "收尾" } }).then((t) => t?.assigneeId)).toBe(mate.id);
  await expect(page.getByText("收尾", { exact: true })).toBeVisible();
});
