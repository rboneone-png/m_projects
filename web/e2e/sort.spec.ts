import { expect, test } from "@playwright/test";
import { APP, createUser, db, loginCookie } from "./helpers";
import { parseSort, sortTasks } from "../src/lib/taskFilter";

test.describe("看板排序（純函式）", () => {
  const t = (id: string, dueDate: string | null, priority: string) => ({ id, dueDate, priority });
  const list = [t("a", null, "low"), t("b", "2027-05-01", "medium"), t("c", "2027-03-01", "high"), t("d", "2027-03-01", "low"), t("e", null, "high")];
  test("依截止日：近到遠、沒有的在最後；同日維持原順序", () => {
    expect(sortTasks(list, "due").map((x) => x.id)).toEqual(["c", "d", "b", "a", "e"]);
  });
  test("依優先級：高到低；同級維持原順序", () => {
    expect(sortTasks(list, "priority").map((x) => x.id)).toEqual(["c", "e", "b", "a", "d"]);
  });
  test("手動：原樣；不改動原陣列；不認得的值當手動", () => {
    expect(sortTasks(list, "manual")).toBe(list);
    sortTasks(list, "due");
    expect(list.map((x) => x.id)).toEqual(["a", "b", "c", "d", "e"]);
    expect(parseSort("due")).toBe("due");
    expect(parseSort("zzz")).toBe("manual");
    expect(parseSort(null)).toBe("manual");
  });
});

test("瀏覽器：切換排序 → 卡片順序改變、網址保留、排序時不能上下移；換回手動恢復", async ({ page }) => {
  const u = await createUser({ name: "排序者" });
  const p = await db.project.create({ data: { name: "排序專案", members: { create: { userId: u.id, role: "owner" } } } });
  const base = Date.now();
  await db.task.create({ data: { projectId: p.id, title: "甲-沒日期低", priority: "low", position: base + 1 } });
  await db.task.create({ data: { projectId: p.id, title: "乙-晚高", priority: "high", dueDate: new Date("2027-06-01"), position: base + 2 } });
  await db.task.create({ data: { projectId: p.id, title: "丙-早中", priority: "medium", dueDate: new Date("2027-02-01"), position: base + 3 } });
  await page.context().addCookies([{ name: "session", value: (await loginCookie(u.email)).split("=")[1], url: APP }]);
  const titles = () => page.getByTestId("card").locator("a.font-medium").allInnerTexts();
  await page.goto(`/projects/${p.id}`);
  expect(await titles()).toEqual(["甲-沒日期低", "乙-晚高", "丙-早中"]);
  await expect(page.getByRole("button", { name: /^上移/ })).toHaveCount(3);

  await page.getByLabel("排序").selectOption("due");
  await expect.poll(titles).toEqual(["丙-早中", "乙-晚高", "甲-沒日期低"]);
  await expect(page).toHaveURL(/sort=due/);
  await expect(page.getByRole("button", { name: /^上移/ })).toHaveCount(0);

  await page.getByLabel("排序").selectOption("priority");
  await expect.poll(titles).toEqual(["乙-晚高", "丙-早中", "甲-沒日期低"]);

  await page.reload();
  await expect(page.getByLabel("排序")).toHaveValue("priority"); // 重新整理保留
  await page.getByLabel("優先級").selectOption("high"); // 換篩選時排序不會掉
  await expect(page).toHaveURL(/sort=priority/);

  await page.getByLabel("排序").selectOption("manual");
  await expect(page).not.toHaveURL(/sort=/);
  await page.getByLabel("優先級").selectOption("");
  await expect.poll(titles).toEqual(["甲-沒日期低", "乙-晚高", "丙-早中"]);
  await expect(page).not.toHaveURL(/sort=/);
});
