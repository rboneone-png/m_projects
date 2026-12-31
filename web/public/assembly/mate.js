// 面的幾何辨識與貼合運算（不碰畫面）。
import { Vector3, Quaternion } from "three";

/** 3x3 對稱矩陣的特徵分解（Jacobi），依特徵值由小到大回傳。 */
function eigenSym(m) {
  const a = m.map((r) => r.slice());
  const v = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
  for (let it = 0; it < 50; it++) {
    let p = 0, q = 1;
    if (Math.abs(a[0][2]) > Math.abs(a[p][q])) { p = 0; q = 2; }
    if (Math.abs(a[1][2]) > Math.abs(a[p][q])) { p = 1; q = 2; }
    if (Math.abs(a[p][q]) < 1e-12) break;
    const th = 0.5 * Math.atan2(2 * a[p][q], a[q][q] - a[p][p]);
    const c = Math.cos(th), s = Math.sin(th);
    for (let k = 0; k < 3; k++) {
      const akp = a[k][p], akq = a[k][q];
      a[k][p] = c * akp - s * akq; a[k][q] = s * akp + c * akq;
    }
    for (let k = 0; k < 3; k++) {
      const apk = a[p][k], aqk = a[q][k];
      a[p][k] = c * apk - s * aqk; a[q][k] = s * apk + c * aqk;
      const vkp = v[k][p], vkq = v[k][q];
      v[k][p] = c * vkp - s * vkq; v[k][q] = s * vkp + c * vkq;
    }
  }
  return [0, 1, 2].map((i) => ({ value: a[i][i], vector: new Vector3(v[0][i], v[1][i], v[2][i]) }))
    .sort((x, y) => x.value - y.value);
}

function solve3(M, b) {
  const det = (m) => m[0][0] * (m[1][1] * m[2][2] - m[1][2] * m[2][1])
    - m[0][1] * (m[1][0] * m[2][2] - m[1][2] * m[2][0])
    + m[0][2] * (m[1][0] * m[2][1] - m[1][1] * m[2][0]);
  const d = det(M);
  if (Math.abs(d) < 1e-12) return null;
  return [0, 1, 2].map((c) => det(M.map((r, i) => r.map((x, j) => (j === c ? b[i] : x)))) / d);
}

export const anyPerp = (n) =>
  new Vector3().crossVectors(n, Math.abs(n.x) < 0.9 ? new Vector3(1, 0, 0) : new Vector3(0, 1, 0)).normalize();

/**
 * 辨識一個 B-rep 面（第 first..last 個三角形）是平面、圓柱面或其他。
 * 座標皆為零件區域座標。
 */
export function analyzeFace(pos, index, first, last) {
  const tris = [], used = new Set();
  const center = new Vector3(), sumN = new Vector3();
  let area = 0;
  const vert = (i) => new Vector3(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]);
  for (let t = first; t <= last; t++) {
    const ids = [index[t * 3], index[t * 3 + 1], index[t * 3 + 2]];
    const [a, b, c] = ids.map(vert);
    const n = b.clone().sub(a).cross(c.clone().sub(a));
    const s = n.length() / 2;
    if (s < 1e-10) continue;
    n.normalize();
    const g = a.clone().add(b).add(c).divideScalar(3);
    ids.forEach((i) => used.add(i));
    tris.push({ n, g, s });
    center.addScaledVector(g, s);
    sumN.addScaledVector(n, s);
    area += s;
  }
  const points = [...used].map(vert);
  if (!area) return { type: "other", center, points };
  center.divideScalar(area);

  const mean = sumN.clone().normalize();
  if (sumN.length() > 0 && tris.every((t) => t.n.dot(mean) > 0.9999))
    return { type: "plane", center, normal: mean, points };

  // 圓柱面：所有法線都垂直於軸
  const C = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
  for (const { n, s } of tris) {
    const k = n.toArray();
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) C[i][j] += (s / area) * k[i] * k[j];
  }
  const eig = eigenSym(C);
  const axis = eig[0].vector.normalize();
  if (eig[0].value > 1e-4 || eig[1].value < 0.005) return { type: "other", center, points };
  // 讓軸向固定朝主要分量的正向
  const k = axis.toArray().reduce((m, x, i, arr) => (Math.abs(x) > Math.abs(arr[m]) ? i : m), 0);
  if (axis.getComponent(k) < 0) axis.negate();

  const u = anyPerp(axis), w = new Vector3().crossVectors(axis, u);
  const M = [[0, 0, 0], [0, 0, 0], [0, 0, 0]], rhs = [0, 0, 0];
  let tMin = Infinity, tMax = -Infinity;
  const pts2 = points.map((p) => {
    const d = p.clone().sub(center);
    const t = d.dot(axis);
    tMin = Math.min(tMin, t); tMax = Math.max(tMax, t);
    return [d.dot(u), d.dot(w)];
  });
  for (const [x, y] of pts2) {
    const row = [x, y, 1], z = x * x + y * y;
    for (let i = 0; i < 3; i++) { rhs[i] += row[i] * z; for (let j = 0; j < 3; j++) M[i][j] += row[i] * row[j]; }
  }
  const sol = solve3(M, rhs);
  if (!sol) return { type: "other", center, points };
  const cx = sol[0] / 2, cy = sol[1] / 2;
  const radius = Math.sqrt(sol[2] + cx * cx + cy * cy);
  const rms = Math.sqrt(pts2.reduce((s, [x, y]) => s + (Math.hypot(x - cx, y - cy) - radius) ** 2, 0) / pts2.length);
  if (!(radius > 0) || rms > radius * 0.02) return { type: "other", center, points };

  const base = center.clone().addScaledVector(u, cx).addScaledVector(w, cy);
  const mid = base.clone().addScaledVector(axis, (tMin + tMax) / 2);
  const ends = [base.clone().addScaledVector(axis, tMin), base.clone().addScaledVector(axis, tMax)];
  const outward = tris.reduce((s, t) => {
    const d = t.g.clone().sub(mid);
    d.addScaledVector(axis, -d.dot(axis));
    return s + t.s * t.n.dot(d.normalize());
  }, 0);
  return { type: "cylinder", center: mid, axis, radius, length: tMax - tMin, hole: outward < 0, ends, points };
}

/** 各貼合方式：need 是兩次點選需要的特徵種類。 */
export const MATES = {
  face: { label: "面貼合", need: "plane", opts: ["offset", "center"], tip: "兩平面面對面接觸" },
  flush: { label: "面齊平", need: "plane", opts: ["offset", "center"], tip: "兩平面朝同方向、位於同一平面" },
  axis: { label: "同軸", need: "cylinder", opts: ["flip", "center", "offset"], tip: "讓孔與軸、孔與孔的中心線重合" },
  point: { label: "點重合", need: "point", opts: [], tip: "吸附到頂點、面中心或孔端中心" },
  centers: { label: "面中心重合", need: "face", opts: [], tip: "只平移，讓兩個面的中心重合" },
  parallel: { label: "平行", need: "plane", opts: ["flip"], tip: "只轉方向，不移動位置" },
  perpendicular: { label: "垂直", need: "plane", opts: [], tip: "只轉方向，讓兩平面成 90 度" },
  angle: { label: "角度", need: "plane", opts: ["angle"], tip: "讓兩平面法線成指定角度" },
};

/**
 * 計算移動件要套用的旋轉與平移（世界座標）。
 * A = 移動件的特徵，B = 固定件的特徵；特徵含 point、dir。
 * 回傳 { q, pivot, t }：新位置 = q(舊位置 - pivot) + pivot + t。
 */
export function solveMate(type, A, B, o) {
  const q = new Quaternion(), t = new Vector3(), pivot = A.point.clone();
  const nA = A.dir?.clone(), nB = B.dir?.clone();
  const between = () => B.point.clone().sub(A.point);
  switch (type) {
    case "face":
    case "flush": {
      q.setFromUnitVectors(nA, type === "face" ? nB.clone().negate() : nB);
      const d = between();
      if (o.center) t.copy(d);
      else t.copy(nB).multiplyScalar(d.dot(nB));
      t.addScaledVector(nB, o.offset);
      break;
    }
    case "axis": {
      const target = nB.clone().multiplyScalar(nA.dot(nB) < 0 ? -1 : 1);
      if (o.flip) target.negate();
      q.setFromUnitVectors(nA, target);
      const d = between();
      if (o.center) t.copy(d).addScaledVector(nB, o.offset);
      else t.copy(d).addScaledVector(nB, -d.dot(nB));
      break;
    }
    case "point":
    case "centers":
      t.copy(between());
      break;
    case "parallel": {
      const target = nB.clone().multiplyScalar(nA.dot(nB) < 0 ? -1 : 1);
      if (o.flip) target.negate();
      q.setFromUnitVectors(nA, target);
      break;
    }
    case "perpendicular":
    case "angle": {
      const deg = type === "angle" ? o.angle : 90;
      const about = new Vector3().crossVectors(nB, nA);
      if (about.lengthSq() < 1e-10) about.copy(anyPerp(nB));
      const target = nB.clone().applyAxisAngle(about.normalize(), (deg * Math.PI) / 180);
      q.setFromUnitVectors(nA, target);
      break;
    }
    default:
      throw new Error("未知的貼合方式：" + type);
  }
  return { q, pivot, t };
}

export const MEASURES = {
  distance: { label: "點距", need: "point", picks: 2, tip: "兩點距離（吸附頂點、面中心、孔端中心，否則取點到的位置）" },
  planes: { label: "面距／夾角", need: "plane", picks: 2, tip: "平行面量距離，否則量法線夾角" },
  diameter: { label: "直徑", need: "cylinder", picks: 1, tip: "點孔壁或軸側面" },
  axes: { label: "軸距", need: "cylinder", picks: 2, tip: "兩個孔或軸的中心線距離" },
};

const mm = (v) => `${(Math.round(v * 100) / 100 || 0).toFixed(2)} mm`;
const deg = (rad) => `${(Math.round((rad * 18000) / Math.PI) / 100).toFixed(2)}°`;

/** A、B 為世界座標特徵。回傳 { text, from, to }。 */
export function measure(type, A, B) {
  if (type === "diameter") {
    const side = anyPerp(A.dir).multiplyScalar(A.radius);
    return { text: `⌀ ${mm(A.radius * 2)}（長 ${mm(A.length)}）`, from: A.point.clone().sub(side), to: A.point.clone().add(side) };
  }
  const d = B.point.clone().sub(A.point);
  if (type === "distance") {
    const [x, y, z] = d.toArray().map((v) => Math.abs(v).toFixed(2));
    return { text: `${mm(d.length())}（X ${x}／Y ${y}／Z ${z}）`, from: A.point, to: B.point };
  }
  const parallel = Math.abs(A.dir.dot(B.dir)) > 0.99999;
  if (type === "planes") {
    if (!parallel) return { text: `夾角 ${deg(A.dir.angleTo(B.dir))}`, from: A.point, to: B.point };
    const h = d.dot(A.dir);
    return { text: `面距 ${mm(Math.abs(h))}`, from: A.point, to: A.point.clone().addScaledVector(A.dir, h) };
  }
  if (parallel) {
    const perp = d.addScaledVector(A.dir, -d.dot(A.dir));
    return { text: `軸距 ${mm(perp.length())}`, from: A.point, to: A.point.clone().add(perp) };
  }
  // 不平行：兩直線最近點
  const c = A.dir.dot(B.dir), da = d.dot(A.dir), db = d.dot(B.dir), den = 1 - c * c;
  const from = A.point.clone().addScaledVector(A.dir, (da - c * db) / den);
  const to = B.point.clone().addScaledVector(B.dir, (c * da - db) / den);
  return { text: `軸最短距離 ${mm(from.distanceTo(to))}，夾角 ${deg(Math.acos(Math.min(1, Math.abs(c))))}`, from, to };
}
