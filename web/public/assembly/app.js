import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { TransformControls } from "three/addons/controls/TransformControls.js";
import { analyzeFace, solveMate, measure, MATES, MEASURES } from "./mate.js";
import { createSteps } from "./steps.js";
import { bomCsv, meshVolume } from "./bom.js";

const $ = (id) => document.getElementById(id);
const V = THREE.Vector3, Q = THREE.Quaternion, DEG = 180 / Math.PI;
const COLORS = [0x8fb3d9, 0xd9a86c, 0x9ccc7a, 0xc99ad9, 0xd98f8f, 0x7fd0c4, 0xd6cf7a, 0xa9b0ba];

const sources = new Map();   // id -> { id, name, data(base64), meshes[] }
const parts = new Map();     // id -> part（含已刪除，供復原）
let order = [];              // 目前存在的零件 id
let nextId = 1, selected = null, tool = "select", mateType = null, pickA = null, lastMate = null;
let measureType = null, measureA = null;
const measurements = [];     // { type, a, b }，特徵存零件區域座標，零件移動後自動重算
const section = { on: false, axis: 2, flip: false, pos: 0 };
const clipPlanes = [];       // 所有零件材質共用
let clashes = [], clashSignature = "", activeClash = null;

/* ---------- 場景 ---------- */
const view = $("view");
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(devicePixelRatio);
renderer.localClippingEnabled = true;
view.prepend(renderer.domElement);
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x232830);
THREE.Object3D.DEFAULT_UP.set(0, 0, 1);
const camera = new THREE.PerspectiveCamera(35, 1, 0.5, 100000);
camera.up.set(0, 0, 1);
camera.position.set(180, -220, 160);
const orbit = new OrbitControls(camera, renderer.domElement);
scene.add(new THREE.HemisphereLight(0xffffff, 0x444a55, 1.8));
const sun = new THREE.DirectionalLight(0xffffff, 1.2);
sun.position.set(1, -1, 2);
camera.add(sun);
scene.add(camera);
const grid = new THREE.GridHelper(400, 40, 0x56606e, 0x363d47);
grid.rotation.x = Math.PI / 2;
grid.position.z = -0.05; // 避免和零件底面閃爍
scene.add(grid);

const gizmo = new TransformControls(camera, renderer.domElement);
scene.add(gizmo.getHelper());
gizmo.addEventListener("dragging-changed", (e) => {
  orbit.enabled = !e.value;
  if (!e.value) commit();
});
gizmo.addEventListener("objectChange", () => {
  const p = parts.get(selected);
  p.pos.copy(p.group.position);
  p.quat.copy(p.group.quaternion);
  showProps();
});

const marker = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 12),
  new THREE.MeshBasicMaterial({ color: 0xffd54a, depthTest: false }));
marker.renderOrder = 10;
marker.visible = false;
scene.add(marker);

new ResizeObserver(() => {
  const { clientWidth: w, clientHeight: h } = view;
  if (!w || !h) return;
  renderer.setSize(w, h);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}).observe(view);
let lastFrame = performance.now();
renderer.setAnimationLoop((now) => {
  steps.tick(Math.min((now - lastFrame) / 1000, 0.1));
  lastFrame = now;
  if (marker.visible) marker.scale.setScalar(camera.position.distanceTo(marker.position) * 0.006);
  renderer.render(scene, camera);
  placeTags();
});

const status = (msg, error = false) => { $("status").textContent = msg; $("status").className = error ? "error" : ""; };

const steps = createSteps({
  parts,
  order: () => order,
  selected: () => selected,
  faces: (id) => sources.get(parts.get(id).sourceId).meshes[parts.get(id).meshIndex].faces,
  status,
  refresh: () => apply(),
  beforePlay() {
    if (mateType) setMate(mateType);
    if (measureType) setMeasure(measureType);
    $("explode").value = 0;
    selected = null;
    apply();
  },
});

/* ---------- STEP 讀取 ---------- */
let worker, seq = 0;
const jobs = new Map();
function readStep(buffer) {
  if (!worker) {
    worker = new Worker("step-worker.js");
    worker.onmessage = (e) => {
      const job = jobs.get(e.data.id);
      jobs.delete(e.data.id);
      e.data.error ? job.reject(new Error(e.data.error)) : job.resolve(e.data.meshes);
    };
    worker.onerror = (e) => {
      for (const j of jobs.values()) j.reject(new Error(e.message || "讀檔程式載入失敗"));
      jobs.clear();
      worker.terminate();
      worker = null;
    };
  }
  return new Promise((resolve, reject) => {
    jobs.set(++seq, { resolve, reject });
    worker.postMessage({ id: seq, buffer });
  });
}

const toBase64 = (buf) => {
  const b = new Uint8Array(buf);
  let s = "";
  for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000));
  return btoa(s);
};
const fromBase64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0)).buffer;

/** 把一個 mesh 轉成以包圍盒中心為原點的幾何與面特徵。 */
function prepare(m) {
  const pos = Float32Array.from(m.attributes.position.array);
  const index = Uint32Array.from(m.index.array);
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  g.setIndex(new THREE.BufferAttribute(index, 1));
  g.computeBoundingBox();
  const center = g.boundingBox.getCenter(new V());
  g.translate(-center.x, -center.y, -center.z);
  if (m.attributes.normal) g.setAttribute("normal", new THREE.Float32BufferAttribute(m.attributes.normal.array, 3));
  else g.computeVertexNormals();
  g.computeBoundingSphere();
  const ranges = m.brep_faces?.length ? m.brep_faces : [{ first: 0, last: index.length / 3 - 1 }];
  const faces = ranges.map((f) => ({ first: f.first, last: f.last, ...analyzeFace(g.attributes.position.array, index, f.first, f.last) }));
  return { geometry: g, faces, center, edges: new THREE.EdgesGeometry(g, 30), name: m.name, color: m.color };
}

async function loadSource(name, buffer, id = "s" + nextId++) {
  const data = toBase64(buffer);
  const meshes = (await readStep(buffer)).map(prepare);
  const src = { id, name, data, meshes };
  sources.set(id, src);
  return src;
}

function createPart(src, meshIndex, o = {}) {
  const m = src.meshes[meshIndex];
  const id = o.id ?? "p" + nextId++;
  const color = o.color ?? (m.color
    ? "#" + new THREE.Color().setRGB(...m.color, THREE.SRGBColorSpace).getHexString()
    : "#" + COLORS[order.length % COLORS.length].toString(16).padStart(6, "0"));
  const material = new THREE.MeshStandardMaterial({
    color, metalness: 0.15, roughness: 0.65, side: THREE.DoubleSide,
    polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1,
    clippingPlanes: clipPlanes,
  });
  const mesh = new THREE.Mesh(m.geometry, material);
  mesh.userData.partId = id;
  // 剖開後看到的是內側背面：另外用深色單色畫一層當剖切面，深度略往前以免和接觸面閃爍
  const cap = new THREE.Mesh(m.geometry, new THREE.MeshBasicMaterial({
    side: THREE.BackSide, clippingPlanes: clipPlanes,
    polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
  }));
  const group = new THREE.Group();
  group.add(cap);
  group.add(mesh, new THREE.LineSegments(m.edges, new THREE.LineBasicMaterial({ color: 0x1b1f24, clippingPlanes: clipPlanes })));
  const base = src.name.replace(/\.(step|stp)$/i, "") + (src.meshes.length > 1 ? `-${m.name || meshIndex + 1}` : "");
  const part = {
    id, sourceId: src.id, meshIndex, group, mesh, cap,
    name: o.name ?? uniqueName(base),
    color, visible: o.visible ?? true, locked: o.locked ?? false, opacity: o.opacity ?? 1,
    pos: o.pos ? new V(...o.pos) : m.center.clone(),
    quat: o.quat ? new Q(...o.quat) : new Q(),
  };
  parts.set(id, part);
  order.push(id);
  scene.add(group);
  return part;
}

function uniqueName(base) {
  const used = new Set(order.map((i) => parts.get(i).name));
  if (!used.has(base)) return base;
  let n = 2;
  while (used.has(`${base} (${n})`)) n++;
  return `${base} (${n})`;
}

const worldBox = () => {
  const box = new THREE.Box3();
  scene.updateMatrixWorld(true);
  for (const id of order) if (parts.get(id).visible) box.expandByObject(parts.get(id).mesh);
  return box;
};

/** 新零件排在現有組件右側，底面落在格面上。 */
function placeNew(added) {
  let x = 0;
  const old = order.filter((i) => !added.includes(parts.get(i)));
  if (old.length) {
    const b = new THREE.Box3();
    scene.updateMatrixWorld(true);
    old.forEach((i) => b.expandByObject(parts.get(i).mesh));
    x = b.max.x + 15;
  }
  // 同一檔案內的多個零件保持原本的相對位置
  const b = new THREE.Box3();
  scene.updateMatrixWorld(true);
  added.forEach((p) => b.expandByObject(p.mesh));
  const shift = new V(old.length ? x - b.min.x : -(b.min.x + b.max.x) / 2, -(b.min.y + b.max.y) / 2, -b.min.z);
  added.forEach((p) => p.pos.add(shift));
  apply();
}

async function busy(text, fn) {
  $("busy").textContent = text;
  $("busy").hidden = false;
  try { await fn(); }
  finally { $("busy").hidden = true; }
}

async function addFiles(files) {
  const failed = [];
  let n = 0;
  await busy("讀取中…（第一次需下載約 8 MB 的 STEP 函式庫）", async () => {
    for (const f of files) {
      try {
        const src = await loadSource(f.name, await f.arrayBuffer());
        const added = src.meshes.map((_, i) => createPart(src, i));
        apply();
        placeNew(added);
        n += added.length;
      } catch (e) {
        failed.push(`${f.name}：${e.message}`);
      }
    }
  });
  if (n) { commit(); fit(); }
  status(failed.length ? "讀取失敗 " + failed.join("；") : `已加入 ${n} 個零件`, failed.length > 0);
}

async function addSamples() {
  const files = [];
  try {
    for (const n of ["base_plate", "cover_plate", "pin"]) {
      const r = await fetch(`samples/${n}.step`);
      if (!r.ok) throw new Error(r.statusText);
      files.push(new File([await r.arrayBuffer()], `${n}.step`));
    }
  } catch (e) {
    return status("範例讀不到：" + e.message, true);
  }
  await addFiles(files);
}

/* ---------- 狀態與畫面 ---------- */
function explodeOffsets() {
  const k = $("explode").value / 100;
  const out = new Map();
  if (!k) return out;
  const centers = order.map((i) => [i, parts.get(i).pos]);
  const mid = centers.reduce((s, [, p]) => s.add(p), new V()).divideScalar(centers.length || 1);
  for (const [i, p] of centers) out.set(i, p.clone().sub(mid).multiplyScalar(k * 2.5));
  return out;
}

/** 依資料更新 3D 物件、清單與屬性欄。 */
function apply() {
  const off = explodeOffsets();
  for (const p of parts.values()) {
    const alive = order.includes(p.id);
    p.group.visible = alive && p.visible;
    p.group.position.copy(p.pos);
    if (off.has(p.id)) p.group.position.add(off.get(p.id));
    p.group.quaternion.copy(p.quat);
    p.mesh.material.color.set(p.color);
    p.mesh.material.emissive.set(p.id === selected ? 0x1a3a66 : 0x000000);
    setOpacity(p);
  }
  if (selected && !order.includes(selected)) selected = null;
  const p = parts.get(selected);
  if (p && p.visible && !p.locked && tool !== "select" && !mateType && !measureType && !off.size && !steps.active()) {
    gizmo.setMode(tool);
    gizmo.attach(p.group);
  } else gizmo.detach();
  $("empty").hidden = order.length > 0;
  updateSection();
  updateMeasurements();
  updateClashes();
  $("bRemove").disabled = !selected;
  renderList();
  showProps();
  steps.render();
  steps.pose();
}

function setOpacity(p) {
  const m = p.mesh.material, see = p.opacity < 1;
  if (m.transparent !== see) m.needsUpdate = true;
  m.transparent = see;
  m.depthWrite = !see;
  m.opacity = p.opacity;
  const c = p.cap.material;
  p.cap.visible = section.on;
  c.color.set(p.color).multiplyScalar(0.35);
  if (c.transparent !== see) c.needsUpdate = true;
  Object.assign(c, { transparent: see, depthWrite: !see, opacity: p.opacity });
}

function renderList() {
  $("count").textContent = order.length;
  $("list").replaceChildren(...order.map((id) => {
    const p = parts.get(id);
    const li = document.createElement("li");
    li.className = (id === selected ? "sel " : "") + (p.visible ? "" : "hidden-part");
    const dot = document.createElement("span");
    dot.className = "dot";
    dot.style.background = p.color;
    const name = document.createElement("span");
    name.className = "name";
    name.textContent = name.title = p.name;
    const btn = (text, title, fn) => {
      const b = document.createElement("button");
      b.textContent = text;
      b.title = title;
      b.onclick = (e) => { e.stopPropagation(); fn(); commit(); apply(); };
      return b;
    };
    li.append(dot, name,
      btn(p.visible ? "顯" : "隱", "顯示／隱藏", () => (p.visible = !p.visible)),
      btn(p.locked ? "鎖" : "開", "鎖定／解鎖位置", () => (p.locked = !p.locked)));
    const del = document.createElement("button");
    del.textContent = "✕";
    del.title = "刪除零件（可復原）";
    del.onclick = (e) => { e.stopPropagation(); remove(id); };
    li.append(del);
    li.onclick = () => { selected = id; apply(); };
    return li;
  }));
}

const round = (v) => Math.round(v * 1000) / 1000 || 0;
function showProps() {
  const p = parts.get(selected);
  $("props").hidden = !p;
  $("noSel").hidden = !!p;
  if (!p) return;
  const e = new THREE.Euler().setFromQuaternion(p.quat);
  $("pOpacityText").textContent = `${Math.round(p.opacity * 100)}%`;
  const values = { pName: p.name, pColor: p.color, pOpacity: String(Math.round(p.opacity * 100)), px: p.pos.x, py: p.pos.y, pz: p.pos.z, rx: e.x * DEG, ry: e.y * DEG, rz: e.z * DEG };
  for (const [id, v] of Object.entries(values)) {
    if (document.activeElement !== $(id)) $(id).value = typeof v === "number" ? round(v) : v;
    $(id).disabled = p.locked && /^[pr][xyz]$/.test(id);
  }
}

/* ---------- 復原／重做 ---------- */
const snapshot = () => JSON.stringify(order.map((id) => {
  const p = parts.get(id);
  return { id, name: p.name, color: p.color, visible: p.visible, locked: p.locked, opacity: p.opacity, pos: p.pos.toArray(), quat: p.quat.toArray() };
}));
let history = [snapshot()], cursor = 0;
function commit(keepMate = false) {
  steps.halt();
  if (!keepMate) lastMate = null;
  const s = snapshot();
  if (s !== history[cursor]) {
    history.length = cursor + 1;
    history.push(s);
    cursor++;
  }
  syncHistory();
}
function syncHistory() {
  $("bUndo").disabled = cursor === 0;
  $("bRedo").disabled = cursor === history.length - 1;
}
function travel(step) {
  const next = cursor + step;
  if (next < 0 || next >= history.length) return;
  cursor = next;
  steps.halt();
  const list = JSON.parse(history[cursor]);
  order = list.map((s) => s.id);
  for (const s of list) {
    const p = parts.get(s.id);
    Object.assign(p, { name: s.name, color: s.color, visible: s.visible, locked: s.locked, opacity: s.opacity });
    p.pos.fromArray(s.pos);
    p.quat.fromArray(s.quat);
  }
  lastMate = null;
  clearPick();
  syncHistory();
  apply();
}

/* ---------- 貼合 ---------- */
const options = () => ({
  offset: Number($("oOffset").value) || 0,
  angle: Number($("oAngle").value) || 0,
  center: $("oCenter").checked,
  flip: $("oFlip").checked,
});

let highlightA = null, highlightHover = null;
function faceHighlight(part, face, color) {
  const src = part.mesh.geometry;
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", src.attributes.position);
  g.setIndex(new THREE.BufferAttribute(src.index.array.slice(face.first * 3, (face.last + 1) * 3), 1));
  const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({
    color, transparent: true, opacity: 0.6, side: THREE.DoubleSide, depthWrite: false,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, clippingPlanes: clipPlanes,
  }));
  part.group.add(m);
  return m;
}
function removeHighlight(m) {
  if (!m) return;
  m.removeFromParent();
  m.material.dispose();
}
function clearPick() {
  pickA = measureA = null;
  removeHighlight(highlightA);
  removeHighlight(highlightHover);
  highlightA = highlightHover = null;
  marker.visible = false;
}

function setMate(type) {
  if (measureType) setMeasure(measureType);
  steps.halt();
  mateType = mateType === type ? null : type;
  lastMate = null;
  clearPick();
  const def = MATES[mateType];
  for (const b of $("mates").children) b.classList.toggle("on", b.dataset.mate === mateType);
  for (const l of $("mateOpts").children) l.hidden = !def?.opts.includes(l.dataset.opt);
  // 同軸預設保留沿軸位置，面貼合預設只沿法向移動
  $("oCenter").checked = false;
  $("oFlip").checked = false;
  $("oOffset").value = 0;
  document.querySelector('[data-opt="center"] span').textContent = mateType === "axis" ? "沿軸向也對齊中點" : "同時對齊面中心";
  $("mateTip").textContent = def ? def.tip + "。先點要移動的零件，再點固定的零件。" : "選一種方式，先點「要移動」的零件，再點「固定」的零件。";
  status(def ? `${def.label}：請點要移動的零件` : "就緒");
  apply();
}

/** 由滑鼠命中點取出特徵（區域座標）。回傳 null 表示種類不符或點在剖切面上。 */
function featureAt(hit, need, freeSnap = false) {
  if (hit.cut) return null;
  const part = parts.get(hit.object.userData.partId);
  const m = sources.get(part.sourceId).meshes[part.meshIndex];
  const face = m.faces.find((f) => hit.faceIndex >= f.first && hit.faceIndex <= f.last);
  if (!face) return null;
  if (need === "plane" && face.type !== "plane") return null;
  if (need === "cylinder" && face.type !== "cylinder") return null;
  let point = face.center, dir = face.normal ?? face.axis;
  if (need === "point") {
    const local = part.group.worldToLocal(hit.point.clone());
    const candidates = [...face.points, ...(face.type === "cylinder" ? [...face.ends, face.center] : [face.center])];
    point = candidates.reduce((best, p) => (p.distanceToSquared(local) < best.distanceToSquared(local) ? p : best));
    // 量測時，離特徵點超過 12 像素就取實際點到的位置
    if (freeSnap && screenDistance(part.group.localToWorld(point.clone()), hit.point) > 12) point = local;
  }
  return { part, face, point: point.clone(), dir: dir?.clone(), radius: face.radius, length: face.length };
}
function screenDistance(a, b) {
  const p = a.clone().project(camera), q = b.clone().project(camera);
  return Math.hypot((p.x - q.x) * view.clientWidth, (p.y - q.y) * view.clientHeight) / 2;
}

const toWorld = (f) => ({
  radius: f.radius, length: f.length,
  point: f.point.clone().applyQuaternion(f.part.quat).add(f.part.pos),
  dir: f.dir?.clone().applyQuaternion(f.part.quat).normalize(),
});

function runMate(type, a, b) {
  const { q, pivot, t } = solveMate(type, toWorld(a), toWorld(b), options());
  a.part.pos.sub(pivot).applyQuaternion(q).add(pivot).add(t);
  a.part.quat.premultiply(q).normalize();
}

function pickMate(hit) {
  const f = hit && featureAt(hit, MATES[mateType].need);
  if (!f) {
    const need = MATES[mateType].need;
    if (hit) status(hit.cut ? "這是剖切面，請點零件原有的表面" : need === "cylinder" ? "這裡不是圓柱面，請點孔壁或軸的側面" : "這裡不是平面，請點平的面", true);
    return;
  }
  if (!pickA) {
    if (f.part.locked) return status(`「${f.part.name}」已鎖定，不能當移動件`, true);
    // 爆炸狀態下也能點（方便選到被擋住的面），運算一律用實際位置
    lastMate = null;
    pickA = f;
    highlightA = faceHighlight(f.part, f.face, 0xffb020);
    status(`移動件：${f.part.name}。請點固定的零件`);
    return;
  }
  if (f.part === pickA.part) return status("兩次要點不同的零件", true);
  const a = pickA;
  const before = { pos: a.part.pos.clone(), quat: a.part.quat.clone() };
  runMate(mateType, a, f);
  clearPick();
  $("explode").value = 0;
  selected = a.part.id;
  commit();
  lastMate = { type: mateType, a, b: f, before };
  apply();
  status(`已完成${MATES[mateType].label}：${a.part.name} → ${f.part.name}（調整右側選項會立即重算）`);
}

/** 改了選項就用相同的兩個特徵重算上一次貼合。 */
function redoMate() {
  if (!lastMate) return;
  const { type, a, b, before } = lastMate;
  a.part.pos.copy(before.pos);
  a.part.quat.copy(before.quat);
  runMate(type, a, b);
  history[cursor] = snapshot();
  apply();
}

/* ---------- 滑鼠 ---------- */
const ray = new THREE.Raycaster();
function hitTest(e) {
  const r = renderer.domElement.getBoundingClientRect();
  ray.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), camera);
  const hits = ray.intersectObjects(order.map((i) => parts.get(i)).filter((p) => p.visible).map((p) => p.mesh), false)
    .filter((h) => clipPlanes.every((c) => c.distanceToPoint(h.point) >= -1e-6));
  const solid = $("pickThrough").checked && hits.find((h) => parts.get(h.object.userData.partId).opacity >= 1);
  const hit = solid || hits[0];
  // 剖面啟用時，點到背面代表點在剖切面上
  if (hit && clipPlanes.length)
    hit.cut = hit.face.normal.clone().transformDirection(hit.object.matrixWorld).dot(ray.ray.direction) > 0;
  return hit;
}
let down = null;
renderer.domElement.addEventListener("pointerdown", (e) => {
  down = e.button === 0 && !gizmo.axis ? [e.clientX, e.clientY] : null;
});
renderer.domElement.addEventListener("pointerup", (e) => {
  if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 4) return;
  down = null;
  if (steps.active()) return;
  const hit = hitTest(e);
  if (mateType) return pickMate(hit);
  if (measureType) return pickMeasure(hit);
  selected = hit ? hit.object.userData.partId : null;
  apply();
});
renderer.domElement.addEventListener("pointermove", (e) => {
  const type = mateType ? MATES[mateType] : MEASURES[measureType];
  if (!type || e.buttons || steps.active()) return;
  removeHighlight(highlightHover);
  highlightHover = null;
  marker.visible = false;
  const hit = hitTest(e);
  const f = hit && featureAt(hit, type.need, !!measureType);
  if (!f) return;
  highlightHover = faceHighlight(f.part, f.face, 0x4aa3ff);
  if (type.need === "point") {
    marker.position.copy(f.part.group.localToWorld(f.point.clone()));
    marker.visible = true;
  }
});

/* ---------- 量測 ---------- */
function setMeasure(type) {
  if (mateType) setMate(mateType);
  steps.halt();
  measureType = measureType === type ? null : type;
  clearPick();
  const def = MEASURES[measureType];
  for (const b of $("measures").children) b.classList.toggle("on", b.dataset.measure === measureType);
  $("measureTip").hidden = !def;
  $("measureTip").textContent = def?.tip ?? "";
  status(def ? `量測${def.label}：${def.tip}` : "就緒");
  apply();
}

function pickMeasure(hit) {
  const def = MEASURES[measureType];
  const f = hit && featureAt(hit, def.need, true);
  if (!f) {
    if (hit) status(hit.cut ? "這是剖切面，請點零件原有的表面" : def.need === "cylinder" ? "請點圓柱面（孔壁或軸側面）" : "請點平面", true);
    return;
  }
  if (def.picks === 2 && !measureA) {
    measureA = f;
    highlightA = faceHighlight(f.part, f.face, 0xffd54a);
    status("請點第二個位置");
    return;
  }
  const m = def.picks === 2 ? { type: measureType, a: measureA, b: f } : { type: measureType, a: f, b: null };
  clearPick();
  addMeasurement(m);
  apply();
  status(m.result.text);
}

function addMeasurement(m) {
  m.line = new THREE.Line(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: 0xffd54a, depthTest: false }));
  m.line.renderOrder = 9;
  m.line.frustumCulled = false;
  m.tag = document.createElement("div");
  m.tag.className = "tag";
  view.append(m.tag);
  scene.add(m.line);
  measurements.push(m);
}

function dropMeasurement(m) {
  m.line.removeFromParent();
  m.line.geometry.dispose();
  m.line.material.dispose();
  m.tag.remove();
  measurements.splice(measurements.indexOf(m), 1);
}

/** 數值用實際位置計算；畫面上的線跟著爆炸位移。 */
function updateMeasurements() {
  const shown = (part) => order.includes(part.id) && part.visible;
  for (const m of measurements) {
    const b = m.b ?? m.a;
    m.active = shown(m.a.part) && shown(b.part) && !steps.active();
    m.result = measure(m.type, toWorld(m.a), m.b && toWorld(m.b));
    const offset = (part) => part.group.position.clone().sub(part.pos);
    m.from = m.result.from.clone().add(offset(m.a.part));
    m.to = m.result.to.clone().add(offset(b.part));
    m.line.geometry.setFromPoints([m.from, m.to]);
    m.line.visible = m.active;
    m.tag.textContent = m.result.text;
  }
  $("bClearM").hidden = !measurements.length;
  $("results").replaceChildren(...measurements.map((m) => {
    const li = document.createElement("li");
    const text = document.createElement("span");
    text.textContent = m.result.text + (m.active ? "" : "（零件隱藏或已刪除）");
    const x = document.createElement("button");
    x.textContent = "×";
    x.title = "移除";
    x.onclick = () => { dropMeasurement(m); apply(); };
    li.append(text, x);
    return li;
  }));
}

function placeTags() {
  for (const m of measurements) {
    const p = m.from.clone().add(m.to).multiplyScalar(0.5).project(camera);
    m.tag.hidden = !m.active || p.z > 1;
    m.tag.style.transform = `translate(-50%, -50%) translate(${((p.x + 1) / 2) * view.clientWidth}px, ${((1 - p.y) / 2) * view.clientHeight}px)`;
  }
}

/* ---------- 干涉檢查與 STEP 匯出 ---------- */
let occ;
function occCall(op, ids) {
  if (!occ) {
    occ = { worker: new Worker("occ-worker.js", { type: "module" }), jobs: new Map(), seq: 0 };
    occ.worker.onmessage = (e) => {
      const { id, progress, result, error } = e.data;
      if (progress) return ($("busy").textContent = progress);
      const job = occ.jobs.get(id);
      occ.jobs.delete(id);
      error ? job.reject(new Error(error)) : job.resolve(result);
    };
    occ.worker.onerror = (e) => {
      for (const j of occ.jobs.values()) j.reject(new Error(e.message || "運算程式載入失敗"));
      occ.worker.terminate();
      occ = null;
    };
  }
  const list = ids.map((key) => {
    const p = parts.get(key);
    const c = sources.get(p.sourceId).meshes[p.meshIndex].center;
    p.mesh.geometry.computeBoundingBox();
    // 世界座標 = R（原始座標 − 中心）+ 位置
    const t = p.pos.clone().sub(c.clone().applyQuaternion(p.quat));
    const m = new THREE.Matrix4().makeRotationFromQuaternion(p.quat).elements;
    return {
      key, name: p.name, sourceId: p.sourceId, center: c.toArray(),
      size: p.mesh.geometry.boundingBox.getSize(new V()).toArray(),
      matrix: [m[0], m[4], m[8], t.x, m[1], m[5], m[9], t.y, m[2], m[6], m[10], t.z],
    };
  });
  const used = [...new Set(list.map((p) => p.sourceId))].map((id) => ({ id, data: sources.get(id).data }));
  return new Promise((resolve, reject) => {
    occ.jobs.set(++occ.seq, { resolve, reject });
    occ.worker.postMessage({ id: occ.seq, op, parts: list, sources: used });
  });
}

async function occRun(text, fn) {
  const buttons = [$("bCheck"), $("bExport")];
  buttons.forEach((b) => (b.disabled = true));
  try { await busy(text, fn); }
  finally { buttons.forEach((b) => (b.disabled = false)); }
}

/** 零件位置或顯示狀態一改變，舊的干涉結果就失效。 */
const poseSignature = () => JSON.stringify(order.map((id) => {
  const p = parts.get(id);
  return [id, p.visible, p.pos.toArray(), p.quat.toArray()];
}));

function clearClashes(message = "檢查顯示中的零件；只有面接觸不算干涉。") {
  for (const c of clashes) {
    c.mesh.removeFromParent();
    c.mesh.geometry.dispose();
    c.mesh.material.dispose();
  }
  clashes = [];
  clashSignature = activeClash = null;
  $("clashInfo").textContent = message;
}

async function checkInterference() {
  const ids = order.filter((id) => parts.get(id).visible);
  if (ids.length < 2) return status("至少要有 2 個顯示中的零件", true);
  clearClashes();
  const signature = poseSignature();
  await occRun("干涉檢查中…（第一次需下載約 23 MB 的函式庫）", async () => {
    try {
      const r = await occCall("interference", ids);
      if (signature !== poseSignature()) return status("檢查期間零件有變動，請重新檢查", true);
      clashSignature = signature;
      clashes = r.pairs.map((p) => {
        const g = new THREE.BufferGeometry();
        g.setAttribute("position", new THREE.BufferAttribute(p.positions, 3));
        const mesh = new THREE.Mesh(g, new THREE.MeshBasicMaterial({
          color: 0xff3b30, side: THREE.DoubleSide, transparent: true, opacity: 0.75,
          depthTest: false, depthWrite: false, clippingPlanes: clipPlanes,
        }));
        mesh.renderOrder = 8;
        scene.add(mesh);
        return { a: p.a, b: p.b, volume: p.volume, mesh };
      });
      const names = (k) => parts.get(k).name;
      let info = clashes.length ? `發現 ${clashes.length} 處干涉（紅色部分），點項目可單獨顯示。` : "沒有發現干涉。";
      if (r.failed.length) info += ` 無法判定：${r.failed.map(([a, b]) => `${names(a)}／${names(b)}`).join("、")}。`;
      if (r.skipped.length) info += ` 未檢查（非實體或對不到）：${r.skipped.join("、")}。`;
      $("clashInfo").textContent = info;
      apply();
      status(info, clashes.length > 0 || r.failed.length > 0);
    } catch (e) {
      status("干涉檢查失敗：" + e.message, true);
    }
  });
}

function updateClashes() {
  if (clashSignature && clashSignature !== poseSignature()) clearClashes("零件有變動，請重新檢查。");
  const exploded = $("explode").value > 0;
  for (const c of clashes) c.mesh.visible = !exploded && !steps.active() && (!activeClash || activeClash === c);
  $("bClearC").hidden = !clashSignature;
  $("clashes").replaceChildren(...clashes.map((c) => {
    const li = document.createElement("li");
    li.className = activeClash === c ? "on" : "";
    li.textContent = `${parts.get(c.a).name} ↔ ${parts.get(c.b).name}：${c.volume.toFixed(2)} mm³`;
    li.onclick = () => { activeClash = activeClash === c ? null : c; apply(); };
    return li;
  }));
}

async function exportStep() {
  if (!order.length) return status("沒有零件可匯出", true);
  const ids = [...order];
  await occRun("匯出 STEP 中…（第一次需下載約 23 MB 的函式庫）", async () => {
    try {
      const { text } = await occCall("export", ids);
      download(text, "組裝.step", "model/step");
      status(`已匯出 STEP，共 ${ids.length} 個零件（含隱藏的）`);
    } catch (e) {
      status("匯出失敗：" + e.message, true);
    }
  });
}

/* ---------- 剖面 ---------- */
function sectionRange() {
  const box = worldBox();
  return box.isEmpty() ? [-100, 100] : [box.min.getComponent(section.axis), box.max.getComponent(section.axis)];
}

function updateSection() {
  clipPlanes.length = 0;
  $("secBox").hidden = !section.on;
  if (!section.on) return;
  // 預設留下離等角視角較遠的一半，剖切面才看得到
  const sign = (section.axis === 1) !== section.flip ? 1 : -1;
  const normal = new V().setComponent(section.axis, sign);
  clipPlanes.push(new THREE.Plane(normal, -sign * section.pos));
  const [min, max] = sectionRange();
  if (document.activeElement !== $("secRange")) $("secRange").value = ((section.pos - min) / (max - min || 1)) * 1000;
  if (document.activeElement !== $("secPos")) $("secPos").value = round(section.pos);
}

function centerSection() {
  const [min, max] = sectionRange();
  section.pos = (min + max) / 2;
  apply();
}

/* ---------- 視角 ---------- */
function fit(dir) {
  const box = worldBox();
  if (box.isEmpty()) return;
  const sphere = box.getBoundingSphere(new THREE.Sphere());
  const d = dir ? new V(...dir).normalize() : camera.position.clone().sub(orbit.target).normalize();
  const half = Math.atan(Math.tan(camera.fov / 2 / DEG) * Math.min(1, camera.aspect));
  orbit.target.copy(sphere.center);
  camera.position.copy(sphere.center).addScaledVector(d, (sphere.radius / Math.sin(half)) * 1.05);
  orbit.update();
}
const VIEWS = { iso: [1, -1.2, 0.9], front: [0, -1, 0], right: [1, 0, 0], top: [0, -0.001, 1] };

/* ---------- 專案檔 ---------- */
function exportBom() {
  if (!order.length) return status("沒有零件可匯出", true);
  const items = order.map((id) => {
    const p = parts.get(id), src = sources.get(p.sourceId), g = p.mesh.geometry;
    g.computeBoundingBox();
    return {
      key: `${p.meshIndex}:${src.data}`, name: p.name, file: src.name,
      size: g.boundingBox.getSize(new V()).toArray(), volume: meshVolume(g), step: steps.numberOf(id),
    };
  });
  download(bomCsv(items), "零件清單.csv", "text/csv;charset=utf-8");
  status(`已匯出零件清單，共 ${order.length} 件`);
}

function download(text, filename, type) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = filename;
  a.hidden = true;
  document.body.append(a); // 放進頁面再點，嵌在 iframe 裡下載檔名才會帶出來
  a.click();
  setTimeout(() => { a.remove(); URL.revokeObjectURL(a.href); }, 10000);
}

function saveProject() {
  const used = new Set(order.map((i) => parts.get(i).sourceId));
  const project = {
    app: "3d-assembly", version: 1,
    sources: [...used].map((id) => { const s = sources.get(id); return { id, name: s.name, data: s.data }; }),
    steps: steps.save(),
    parts: JSON.parse(snapshot()).map((s) => ({ ...s, sourceId: parts.get(s.id).sourceId, meshIndex: parts.get(s.id).meshIndex })),
  };
  download(JSON.stringify(project), "組裝專案.json", "application/json");
  status("專案已下載（內含 STEP 原始檔）");
}

async function openProject(file) {
  try {
    const p = JSON.parse(await file.text());
    if (p.app !== "3d-assembly") throw new Error("不是本工具的專案檔");
    await busy("開啟專案中…", async () => {
      const loaded = new Map();
      // 先全部讀完，成功後才清掉目前內容
      for (const s of p.sources) loaded.set(s.id, await loadSource(s.name, fromBase64(s.data)));
      [...measurements].forEach(dropMeasurement);
      clearClashes();
      for (const part of parts.values()) part.group.removeFromParent();
      parts.clear();
      order = [];
      selected = null;
      clearPick();
      const idMap = new Map();
      for (const s of p.parts) idMap.set(s.id, createPart(loaded.get(s.sourceId), s.meshIndex, { ...s, id: undefined }).id);
      steps.load(p.steps, idMap);
    });
    history = [snapshot()];
    cursor = 0;
    lastMate = null;
    syncHistory();
    apply();
    fit();
    status(`已開啟，共 ${order.length} 個零件`);
  } catch (e) {
    status("開啟失敗：" + e.message, true);
  }
}

/* ---------- 介面事件 ---------- */
function setTool(t) {
  steps.halt();
  tool = t;
  if (mateType) setMate(mateType);
  if (measureType) setMeasure(measureType);
  document.querySelectorAll("[data-tool]").forEach((b) => b.classList.toggle("on", b.dataset.tool === t));
  if (t !== "select") $("explode").value = 0;
  apply();
}
function setSnap() {
  const on = $("snap").checked;
  gizmo.setTranslationSnap(on ? 1 : null);
  gizmo.setRotationSnap(on ? Math.PI / 12 : null);
}
function duplicate() {
  const p = parts.get(selected);
  if (!p) return;
  const copy = createPart(sources.get(p.sourceId), p.meshIndex, { color: p.color, quat: p.quat.toArray(), pos: p.pos.toArray() });
  copy.pos.x += new THREE.Box3().setFromObject(p.mesh).getSize(new V()).x + 10;
  selected = copy.id;
  commit();
  apply();
}
function remove(id = selected) {
  if (!id) return;
  const { name } = parts.get(id);
  order = order.filter((i) => i !== id);
  if (selected === id) selected = null;
  clearPick();
  commit();
  apply();
  status(`已刪除「${name}」，按復原（Ctrl+Z）可取回`);
}

for (const [key, def] of Object.entries(MATES)) {
  const b = document.createElement("button");
  b.textContent = def.label;
  b.title = def.tip;
  b.dataset.mate = key;
  b.onclick = () => setMate(key);
  $("mates").append(b);
}
for (const l of $("mateOpts").children) l.hidden = true;
for (const [key, def] of Object.entries(MEASURES)) {
  const b = document.createElement("button");
  b.textContent = def.label;
  b.title = def.tip;
  b.dataset.measure = key;
  b.onclick = () => setMeasure(key);
  $("measures").append(b);
}
$("bClearM").onclick = () => { [...measurements].forEach(dropMeasurement); apply(); };
$("secOn").onchange = (e) => { section.on = e.target.checked; section.on ? centerSection() : apply(); };
$("secFlip").onchange = (e) => { section.flip = e.target.checked; apply(); };
document.querySelectorAll("[data-axis]").forEach((b) => (b.onclick = () => {
  section.axis = Number(b.dataset.axis);
  document.querySelectorAll("[data-axis]").forEach((x) => x.classList.toggle("on", x === b));
  centerSection();
}));
$("secRange").oninput = (e) => {
  const [min, max] = sectionRange();
  section.pos = min + (max - min) * (e.target.value / 1000);
  apply();
};
$("secPos").onchange = (e) => { section.pos = Number(e.target.value) || 0; apply(); };
$("pOpacity").oninput = (e) => { parts.get(selected).opacity = e.target.value / 100; apply(); };
$("pOpacity").onchange = () => commit();
$("bGhost").onclick = () => {
  if (!selected) return status("請先選一個要保留實心的零件", true);
  order.forEach((id) => (parts.get(id).opacity = id === selected ? 1 : 0.25));
  commit();
  apply();
};
$("bSolid").onclick = () => { order.forEach((id) => (parts.get(id).opacity = 1)); commit(); apply(); };
for (const id of ["oOffset", "oAngle", "oCenter", "oFlip"]) $(id).addEventListener("input", redoMate);

$("bAdd").onclick = () => $("fStep").click();
$("bSample").onclick = addSamples;
$("bOpen").onclick = () => $("fProj").click();
$("bSave").onclick = saveProject;
$("fStep").onchange = (e) => { addFiles([...e.target.files]); e.target.value = ""; };
$("fProj").onchange = (e) => { if (e.target.files[0]) openProject(e.target.files[0]); e.target.value = ""; };
document.querySelectorAll("[data-tool]").forEach((b) => (b.onclick = () => setTool(b.dataset.tool)));
document.querySelectorAll("[data-view]").forEach((b) => (b.onclick = () => fit(VIEWS[b.dataset.view])));
$("bFit").onclick = () => fit();
$("bUndo").onclick = () => travel(-1);
$("bRedo").onclick = () => travel(1);
$("bDup").onclick = duplicate;
$("bDel").onclick = () => remove();
$("bRemove").onclick = () => remove();
$("bCheck").onclick = checkInterference;
$("bClearC").onclick = () => { clearClashes(); apply(); };
$("bExport").onclick = exportStep;
$("bBom").onclick = exportBom;
$("snap").onchange = setSnap;
$("explode").oninput = () => { steps.halt(); clearPick(); apply(); };
$("pName").onchange = (e) => { const p = parts.get(selected); p.name = e.target.value.trim() || p.name; commit(); apply(); };
$("pColor").onchange = (e) => { parts.get(selected).color = e.target.value; commit(); apply(); };
for (const id of ["px", "py", "pz", "rx", "ry", "rz"]) {
  $(id).onchange = () => {
    const p = parts.get(selected);
    const n = (k) => Number($(k).value) || 0;
    if (id[0] === "p") p.pos.set(n("px"), n("py"), n("pz"));
    else p.quat.setFromEuler(new THREE.Euler(n("rx") / DEG, n("ry") / DEG, n("rz") / DEG));
    commit();
    apply();
  };
}
addEventListener("keydown", (e) => {
  if (e.target.matches("input[type=text], input[type=number]")) return;
  const k = e.key.toLowerCase();
  if (e.ctrlKey && k === "z") travel(-1);
  else if (e.ctrlKey && k === "y") travel(1);
  else if (e.ctrlKey && k === "d") duplicate();
  else if (e.ctrlKey) return;
  else if (k === "g") setTool("translate");
  else if (k === "r") setTool("rotate");
  else if (k === "escape") setTool("select");
  else if (k === "delete") remove();
  else return;
  e.preventDefault();
});
addEventListener("dragover", (e) => e.preventDefault());
addEventListener("drop", (e) => {
  e.preventDefault();
  const all = [...e.dataTransfer.files];
  const steps = all.filter((f) => /\.(step|stp)$/i.test(f.name));
  if (steps.length) addFiles(steps);
  else if (all[0]?.name.endsWith(".json")) openProject(all[0]);
  else status("只接受 .step、.stp 或專案 .json", true);
});

setSnap();
syncHistory();
apply();
window.__app = { parts, sources, order: () => order, camera };
