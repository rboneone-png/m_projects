import { expect, test, type Page } from "@playwright/test";
import { APP, createUser, db, loginCookie } from "./helpers";
import { addDays, parseDateOnly, todayIn } from "../src/lib/dates";
import { filterToParams, matchTask, parseFilter, type FilterableTask } from "../src/lib/taskFilter";

const T0 = "2027-03-10";

test.describe("篩選條件（純函式）", () => {
  const base: FilterableTask = { title: "設計 Login 頁", status: "todo", priority: "high", assigneeId: "me1", dueDate: null };
  const f = (s: string) => parseFilter(new URLSearchParams(s));

  test("網址參數解析：不認得的值忽略", () => {
    expect(f("q=%20login%20&who=me&prio=high&due=week")).toEqual({ q: "login", who: "me", prio: "high", due: "week", label: "" });
    expect(f("prio=urgent&due=yesterday")).toEqual({ q: "", who: "", prio: "", due: "", label: "" });
    expect(filterToParams(f("q=a&prio=low")).toString()).toBe("q=a&prio=low");
  });

  test("各條件", () => {
    const m = (t: Partial<typeof base>, s: string) => matchTask({ ...base, ...t }, f(s), "me1", T0);
    expect(m({}, "q=LOGIN")).toBe(true); // 不分大小寫
    expect(m({}, "q=註冊")).toBe(false);
    expect(m({}, "who=me")).toBe(true);
    expect(m({ assigneeId: "u2" }, "who=me")).toBe(false);
    expect(m({ assigneeId: null }, "who=none")).toBe(true);
    expect(m({}, "who=u2")).toBe(false);
    expect(m({ assigneeId: "u2" }, "who=u2")).toBe(true);
    expect(m({}, "prio=low")).toBe(false);
    expect(m({ dueDate: "2027-03-09" }, "due=overdue")).toBe(true);
    expect(m({ dueDate: "2027-03-09", status: "done" }, "due=overdue")).toBe(false);
    expect(m({ dueDate: T0 }, "due=overdue")).toBe(false); // 今天到期不算逾期
    expect(m({ dueDate: T0 }, "due=week")).toBe(true);
    expect(m({ dueDate: "2027-03-16" }, "due=week")).toBe(true);
    expect(m({ dueDate: "2027-03-17" }, "due=week")).toBe(false);
    expect(m({ dueDate: "2027-03-09" }, "due=week")).toBe(false);
    expect(m({}, "due=none")).toBe(true);
    expect(m({ dueDate: T0 }, "due=none")).toBe(false);
    expect(m({ assigneeId: "u2", priority: "high" }, "who=u2&prio=high&q=login")).toBe(true);
  });
});

async function setup() {
  const [me, ann, outsider] = await Promise.all([createUser({ name: "我" }), createUser({ name: "Ann" }), createUser({ name: "外人" })]);
  const today = todayIn("Asia/Taipei");
  const day = (n: number) => parseDateOnly(addDays(today, n))!;
  const project = await db.project.create({
    data: { name: "篩選專案", members: { create: [{ userId: me.id, role: "editor" }, { userId: ann.id, role: "editor" }] } },
  });
  const other = await db.project.create({ data: { name: "另一個專案", members: { create: [{ userId: me.id, role: "viewer" }] } } });
  const gone = await db.project.create({ data: { name: "已離開的專案", members: { create: [{ userId: outsider.id, role: "owner" }] } } });
  const mk = (projectId: string, title: string, extra: object = {}) => db.task.create({ data: { projectId, title, ...extra } });
  await mk(project.id, "首頁 Banner", { assigneeId: me.id, priority: "high", dueDate: day(-2) });
  await mk(project.id, "登入頁", { assigneeId: me.id, dueDate: day(0) });
  await mk(project.id, "註冊頁", { assigneeId: ann.id, priority: "high", dueDate: day(3) });
  await mk(project.id, "文件整理", { priority: "low" });
  await mk(project.id, "已完成的事", { assigneeId: me.id, status: "done", dueDate: day(-1) });
  await mk(other.id, "跨專案任務", { assigneeId: me.id, status: "in_progress", dueDate: day(20) });
  await mk(other.id, "沒有期限的任務", { assigneeId: me.id });
  await mk(gone.id, "不該看到的任務", { assigneeId: me.id, dueDate: day(1) }); // 不是成員（例如被移出）
  return { me, ann, P: project.id, cookie: await loginCookie(me.email) };
}

const login = async (page: Page, cookie: string) =>
  page.context().addCookies([{ name: "session", value: cookie.split("=")[1], url: APP }]);
const cards = (page: Page) => page.locator("main a[href*='/tasks/']");

test("看板：搜尋與篩選，條件存在網址，重新整理後保留，可清除", async ({ page }) => {
  const s = await setup();
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await login(page, s.cookie);
  await page.goto(`/projects/${s.P}`);
  const titles = () => cards(page).allTextContents();
  await expect(cards(page)).toHaveCount(5);

  await page.getByLabel("搜尋任務").fill("頁"); // 即時篩選
  await expect(cards(page)).toHaveCount(3); // 首頁 Banner、登入頁、註冊頁
  await expect(page.getByTestId("filter-count")).toHaveText("符合 3 / 5 個任務");
  await page.getByLabel("搜尋任務").press("Enter");
  await expect(page).toHaveURL(/q=%E9%A0%81/);

  await page.getByLabel("負責人").selectOption({ label: "我負責的" });
  await expect(page).toHaveURL(/who=me/);
  await expect(cards(page)).toHaveCount(2);
  expect((await titles()).sort()).toEqual(["登入頁", "首頁 Banner"].sort());

  await page.getByLabel("負責人").selectOption({ label: "Ann" });
  await expect(cards(page)).toHaveCount(1);
  expect(await titles()).toEqual(["註冊頁"]);

  await page.reload();
  await expect(page.getByLabel("搜尋任務")).toHaveValue("頁");
  await expect(page.getByLabel("負責人")).toHaveValue(s.ann.id);
  expect(await titles()).toEqual(["註冊頁"]);

  await page.getByRole("button", { name: "清除篩選" }).click();
  await expect(cards(page)).toHaveCount(5);
  await expect(page.getByLabel("搜尋任務")).toHaveValue("");
  await expect(page).toHaveURL(`${APP}/projects/${s.P}`);

  await page.goto(`/projects/${s.P}?due=overdue`);
  await expect(cards(page)).toHaveCount(1);
  expect(await titles()).toEqual(["首頁 Banner"]);
  await page.goto(`/projects/${s.P}?due=week&prio=high`);
  await expect(cards(page)).toHaveCount(1);
  expect(await titles()).toEqual(["註冊頁"]);
  await page.goto(`/projects/${s.P}?who=none`);
  await expect(cards(page)).toHaveCount(1);
  expect(await titles()).toEqual(["文件整理"]);
  await expect(page.getByText("優先 低")).toBeVisible(); // 優先級顯示中文
  expect(errors).toEqual([]);
});

test("我的任務：跨專案列出我負責、未完成的任務，依截止日分組", async ({ page }) => {
  const s = await setup();
  await login(page, s.cookie);
  await page.goto("/");
  await page.locator("header").getByRole("link", { name: "我的任務" }).click();
  await page.waitForURL("**/my-tasks");

  await expect(page.getByRole("heading", { level: 1 })).toContainText("4 個未完成");
  const group = (k: string) => page.getByTestId(`group-${k}`).locator("li");
  await expect(group("overdue")).toHaveCount(1);
  await expect(group("overdue")).toContainText("首頁 Banner");
  await expect(group("today")).toContainText("登入頁");
  await expect(page.getByTestId("group-week")).toHaveCount(0); // 空的分組不顯示
  await expect(group("later")).toContainText(["跨專案任務另一個專案進行中"]);
  await expect(group("none")).toContainText("沒有期限的任務");
  await expect(page.getByText("不該看到的任務")).toHaveCount(0);
  await expect(page.getByTestId("group-later").getByText("已完成的事")).toHaveCount(0); // 已完成的不在未完成分組（只會出現在「最近 7 天完成」）
  await expect(page.getByTestId("recent-done")).toContainText("已完成的事");
  await expect(page.getByText("註冊頁")).toHaveCount(0);

  await page.getByText("登入頁").click();
  await page.waitForURL(`**/projects/${s.P}/tasks/**`);
});

test("我的任務：沒有任務時顯示空狀態", async ({ page }) => {
  const u = await createUser({ name: "閒人" });
  await login(page, await loginCookie(u.email));
  await page.goto("/my-tasks");
  await expect(page.getByText("目前沒有指派給你的未完成任務")).toBeVisible();
});
