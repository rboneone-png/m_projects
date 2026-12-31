// 組裝步驟：編排、播放動畫。只改畫面上的位置，不動零件的實際資料。
import { Vector3, Box3 } from "three";

const $ = (id) => document.getElementById(id);
const DIRS = { auto: "自動", "+z": "從上 +Z", "-z": "從下 −Z", "+x": "從右 +X", "-x": "從左 −X", "+y": "從後 +Y", "-y": "從前 −Y" };
const MOVE = 1.2, HOLD = 0.6; // 每一步：移入秒數、停留秒數

/**
 * ctx: parts(Map)、order()、selected()、status(msg, error)、refresh()、beforePlay()
 */
export function createSteps(ctx) {
  let steps = []; // { ids: [], dir: "auto", note: "" }
  let play = null; // { list, index, time, playing }

  const alive = (step) => step.ids.filter((id) => ctx.order().includes(id));
  const usable = () => steps.filter((s) => alive(s).length);
  const names = (step) => alive(step).map((id) => ctx.parts.get(id).name).join("、");

  function assemblyBox() {
    const box = new Box3();
    for (const id of ctx.order()) {
      const p = ctx.parts.get(id);
      p.group.updateMatrixWorld(true);
      box.expandByObject(p.mesh);
    }
    return box;
  }

  /** 移入方向（指向零件起點）。自動：軸件沿自己的軸，其他依相對組件中心的位置，預設由上往下。 */
  function direction(step, id, center) {
    if (step.dir !== "auto") {
      const v = new Vector3();
      v[step.dir[1]] = step.dir[0] === "+" ? 1 : -1;
      return v;
    }
    const p = ctx.parts.get(id);
    const rel = p.pos.clone().sub(center);
    const shaft = ctx.faces(id).find((f) => f.type === "cylinder" && !f.hole);
    if (shaft) {
      const axis = shaft.axis.clone().applyQuaternion(p.quat).normalize();
      const along = rel.dot(axis) || axis.z;
      return along < 0 ? axis.negate() : axis;
    }
    const k = [0, 1, 2].reduce((m, i) => (Math.abs(rel.getComponent(i)) > Math.abs(rel.getComponent(m)) ? i : m), 2);
    return new Vector3().setComponent(k, rel.getComponent(k) < -1e-6 && k !== 2 ? -1 : 1);
  }

  /* ---------- 播放 ---------- */
  function start(autoplay) {
    const list = usable();
    if (!list.length) return ctx.status("還沒有組裝步驟，請先按「自動產生」或「用選取零件新增」", true);
    ctx.beforePlay();
    const box = assemblyBox();
    const center = box.getCenter(new Vector3());
    const distance = Math.max(40, box.getSize(new Vector3()).length() * 0.45);
    const offsets = new Map(), stepOf = new Map();
    list.forEach((s, i) => alive(s).forEach((id) => {
      stepOf.set(id, i);
      offsets.set(id, direction(s, id, center).multiplyScalar(distance));
    }));
    play = { list, offsets, stepOf, index: 0, time: 0, playing: autoplay };
    $("player").hidden = false;
    ctx.refresh();
  }

  function pose() {
    if (!play) return;
    const k = Math.min(play.time / MOVE, 1);
    const eased = k * k * (3 - 2 * k);
    for (const id of ctx.order()) {
      const p = ctx.parts.get(id);
      const i = play.stepOf.get(id);
      p.group.visible = p.visible && (i === undefined || i <= play.index);
      p.group.position.copy(p.pos);
      if (i === play.index) p.group.position.addScaledVector(play.offsets.get(id), 1 - eased);
      p.mesh.material.emissive.set(i === play.index ? 0x3a2a00 : 0x000000);
    }
    const step = play.list[play.index];
    $("caption").textContent = `步驟 ${play.index + 1}／${play.list.length}：${names(step)}${step.note ? " — " + step.note : ""}`;
    $("pPlay").textContent = play.playing ? "暫停" : "播放";
    for (const [n, li] of [...$("steps").children].entries()) li.classList.toggle("on", steps[n] === step);
  }

  function tick(seconds) {
    if (!play?.playing) return;
    play.time += seconds * Number($("speed").value);
    if (play.time >= MOVE + HOLD) {
      if (play.index < play.list.length - 1) { play.index++; play.time = 0; }
      else { play.time = MOVE; play.playing = false; }
    }
    pose();
  }

  function go(delta) {
    if (!play) return;
    play.index = Math.max(0, Math.min(play.list.length - 1, play.index + delta));
    play.time = MOVE;
    play.playing = false;
    pose();
  }

  /** 結束播放但不重畫（呼叫端接著會自己重畫）。 */
  function halt() {
    play = null;
    $("player").hidden = true;
  }

  /* ---------- 編排 ---------- */
  function changed() {
    halt();
    ctx.refresh();
  }

  function assign(step, id) {
    for (const s of steps) if (s !== step) s.ids = s.ids.filter((x) => x !== id);
    if (!step.ids.includes(id)) step.ids.push(id);
    steps = steps.filter((s) => s === step || s.ids.length);
  }

  /** 依頂面由低到高（穿過別件的銷、螺絲會排在後面），同高度大件先裝。 */
  function auto() {
    if (!ctx.order().length) return ctx.status("沒有零件", true);
    const info = ctx.order().map((id) => {
      const p = ctx.parts.get(id);
      p.group.updateMatrixWorld(true);
      const box = new Box3().setFromObject(p.mesh);
      const size = box.getSize(new Vector3());
      return { id, z: Math.round(box.max.z * 10), volume: size.x * size.y * size.z };
    });
    info.sort((a, b) => a.z - b.z || b.volume - a.volume);
    steps = info.map((x) => ({ ids: [x.id], dir: "auto", note: "" }));
    changed();
    ctx.status(`已產生 ${steps.length} 個步驟，可調整順序、方向和說明`);
  }

  function render() {
    $("steps").replaceChildren(...steps.map((s, i) => {
      const li = document.createElement("li");
      const head = document.createElement("div");
      const title = document.createElement("span");
      title.textContent = `${i + 1}. ${names(s) || "（零件已刪除）"}`;
      const btn = (text, tip, fn, off) => {
        const b = document.createElement("button");
        b.textContent = text;
        b.title = tip;
        b.disabled = !!off;
        b.onclick = fn;
        return b;
      };
      const swap = (j) => { [steps[i], steps[j]] = [steps[j], steps[i]]; changed(); };
      head.append(title,
        btn("↑", "往前移", () => swap(i - 1), i === 0),
        btn("↓", "往後移", () => swap(i + 1), i === steps.length - 1),
        btn("＋", "把選取的零件併入此步驟", () => {
          if (!ctx.selected()) return ctx.status("請先選取零件", true);
          assign(s, ctx.selected());
          changed();
        }),
        btn("✕", "移除步驟（不會刪除零件）", () => { steps.splice(i, 1); changed(); }));
      const dir = document.createElement("select");
      for (const [value, label] of Object.entries(DIRS)) dir.add(new Option(label, value));
      dir.value = s.dir;
      dir.onchange = () => { s.dir = dir.value; changed(); };
      const note = document.createElement("input");
      note.type = "text";
      note.placeholder = "說明（例如：鎖緊螺絲）";
      note.value = s.note;
      note.onchange = () => { s.note = note.value.trim(); changed(); };
      const foot = document.createElement("div");
      foot.append(dir, note);
      li.append(head, foot);
      return li;
    }));
  }

  $("bAutoStep").onclick = () => {
    if (steps.length && !$("bAutoStep").dataset.armed) {
      // 已有步驟時要按第二次才覆蓋
      $("bAutoStep").dataset.armed = "1";
      $("bAutoStep").textContent = "再按一次覆蓋";
      setTimeout(() => { delete $("bAutoStep").dataset.armed; $("bAutoStep").textContent = "自動產生"; }, 3000);
      return;
    }
    delete $("bAutoStep").dataset.armed;
    $("bAutoStep").textContent = "自動產生";
    auto();
  };
  $("bAddStep").onclick = () => {
    if (!ctx.selected()) return ctx.status("請先選取零件", true);
    const step = { ids: [], dir: "auto", note: "" };
    steps.push(step);
    assign(step, ctx.selected());
    changed();
  };
  $("bPlaySteps").onclick = () => start(true);
  $("pPlay").onclick = () => {
    if (!play) return;
    // 播完後再按播放：從頭開始
    if (!play.playing && play.index === play.list.length - 1 && play.time >= MOVE) { play.index = 0; play.time = 0; }
    play.playing = !play.playing;
    pose();
  };
  $("pPrev").onclick = () => go(-1);
  $("pNext").onclick = () => go(1);
  $("pStop").onclick = changed;

  return {
    tick, pose, render, halt,
    active: () => !!play,
    /** 零件所在的步驟編號（1 起算），沒有則 ""。 */
    numberOf: (id) => usable().findIndex((s) => s.ids.includes(id)) + 1 || "",
    save: () => usable().map((s) => ({ ids: alive(s), dir: s.dir, note: s.note })),
    load(list, idMap) {
      halt();
      steps = (list ?? []).map((s) => ({
        ids: s.ids.map((id) => idMap.get(id)).filter(Boolean),
        dir: s.dir in DIRS ? s.dir : "auto",
        note: String(s.note ?? ""),
      }));
    },
  };
}
