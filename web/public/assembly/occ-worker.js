// 背景執行緒：用 OpenCascade 做精確的干涉檢查與 STEP 匯出。
// 函式庫與彈簧計算共用本站 /spring/vendor/opencascade（第一次使用時載入，約 23 MB）。
const BASE = new URL("/spring/vendor/opencascade/replicad_single", self.location.href).href;
let ready, oc;
const cache = new Map(); // sourceId -> [{ shape, box }]

async function load() {
  ready ??= import(BASE + ".js").then((m) => m.default({ locateFile: () => BASE + ".wasm" }));
  try { oc = await ready; }
  catch (e) { ready = undefined; throw new Error("干涉／匯出函式庫載入失敗，請重新整理後再試：" + e.message); }
}

const progress = () => new oc.Message_ProgressRange();

function bbox(shape) {
  const b = new oc.Bnd_Box();
  oc.BRepBndLib.AddOptimal(shape, b, false, false);
  return [b.GetXMin(), b.GetYMin(), b.GetZMin(), b.GetXMax(), b.GetYMax(), b.GetZMax()];
}

function explore(shape, kind, avoid = "TopAbs_SHAPE") {
  const out = [];
  const ex = new oc.TopExp_Explorer(shape, oc.TopAbs_ShapeEnum[kind], oc.TopAbs_ShapeEnum[avoid]);
  for (; ex.More(); ex.Next()) out.push(ex.Current());
  return out;
}

/** 讀來源檔，拆成實體（沒有實體的曲面另外收）。 */
function bodies(src) {
  if (cache.has(src.id)) return cache.get(src.id);
  oc.FS.writeFile("/in.step", Uint8Array.from(atob(src.data), (c) => c.charCodeAt(0)));
  const reader = new oc.STEPControl_Reader();
  reader.ReadFile("/in.step");
  reader.TransferRoots(progress());
  const all = reader.OneShape();
  const list = [
    ...explore(all, "TopAbs_SOLID").map((shape) => ({ shape, solid: true })),
    ...explore(all, "TopAbs_SHELL", "TopAbs_SOLID").map((shape) => ({ shape, solid: false })),
    ...explore(all, "TopAbs_FACE", "TopAbs_SHELL").map((shape) => ({ shape, solid: false })),
  ];
  for (const b of list) b.box = bbox(b.shape);
  oc.FS.unlink("/in.step");
  cache.set(src.id, list);
  return list;
}

/** 用包圍盒找出畫面上這個零件對應的實體，再移到目前位置。 */
function place(part, sources) {
  const list = bodies(sources.get(part.sourceId));
  const want = [...part.center.map((c, i) => c - part.size[i] / 2), ...part.center.map((c, i) => c + part.size[i] / 2)];
  const tolerance = Math.max(0.5, Math.hypot(...part.size) * 0.02);
  let best, cost = Infinity;
  for (const b of list) {
    const d = Math.max(...b.box.map((v, i) => Math.abs(v - want[i])));
    if (d < cost) { cost = d; best = b; }
  }
  if (!best || cost > tolerance) return null;
  const trsf = new oc.gp_Trsf();
  trsf.SetValues(...part.matrix);
  const shape = new oc.BRepBuilderAPI_Transform(best.shape, trsf, true, false).Shape();
  return { ...part, shape, solid: best.solid, box: bbox(shape) };
}

function volume(shape) {
  const props = new oc.GProp_GProps();
  oc.BRepGProp.VolumeProperties(shape, props, false, false, false);
  return Math.abs(props.Mass());
}

function triangles(shape) {
  new oc.BRepMesh_IncrementalMesh(shape, 0.05, false, 0.3, false);
  const positions = [];
  for (const f of explore(shape, "TopAbs_FACE")) {
    const loc = new oc.TopLoc_Location();
    const tri = oc.BRep_Tool.Triangulation(oc.TopoDS.Face(f), loc, 0);
    if (!tri) continue;
    const trsf = loc.Transformation();
    for (let i = 1; i <= tri.NbTriangles(); i++) {
      const t = tri.Triangle(i);
      for (let k = 1; k <= 3; k++) {
        const p = tri.Node(t.Value(k)).Transformed(trsf);
        positions.push(p.X(), p.Y(), p.Z());
      }
    }
  }
  return new Float32Array(positions);
}

const overlaps = (a, b) => [0, 1, 2].every((i) => a[i] < b[i + 3] - 1e-6 && b[i] < a[i + 3] - 1e-6);

function interference(placed, id) {
  const pairs = [], failed = [];
  const candidates = [];
  for (let i = 0; i < placed.length; i++)
    for (let j = i + 1; j < placed.length; j++)
      if (overlaps(placed[i].box, placed[j].box)) candidates.push([placed[i], placed[j]]);
  candidates.forEach(([a, b], n) => {
    postMessage({ id, progress: `干涉檢查中… ${n + 1} / ${candidates.length}` });
    try {
      const common = new oc.BRepAlgoAPI_Common(a.shape, b.shape, progress());
      if (!common.IsDone()) throw new Error("布林運算失敗");
      const shape = common.Shape();
      const v = volume(shape);
      // 只是面接觸時體積為 0
      if (v > 0.001) pairs.push({ a: a.key, b: b.key, volume: v, positions: triangles(shape) });
    } catch {
      failed.push([a.key, b.key]);
    }
  });
  return { pairs, failed, tested: candidates.length };
}

/** STEP 字串：非 ASCII 用 \X2\....\X0\ 表示。 */
const stepString = (s) => s.replace(/\\/g, "\\\\").replace(/'/g, "''")
  .replace(/[^\x20-\x7e]+/g, (run) => "\\X2\\" + [...Array(run.length).keys()]
    .map((i) => run.charCodeAt(i).toString(16).padStart(4, "0").toUpperCase()).join("") + "\\X0\\");

function exportStep(placed) {
  const writer = new oc.STEPControl_Writer();
  for (const p of placed) writer.Transfer(p.shape, oc.STEPControl_StepModelType.STEPControl_AsIs, true, progress());
  writer.Write("/out.step");
  let text = oc.FS.readFile("/out.step", { encoding: "utf8" });
  oc.FS.unlink("/out.step");
  // 依寫出順序把預設名稱換成零件名稱
  const pattern = /PRODUCT\s*\(\s*'Open CASCADE STEP translator[^']*',\s*'Open CASCADE STEP translator[^']*'/g;
  if ((text.match(pattern) || []).length === placed.length) {
    let i = 0;
    text = text.replace(pattern, () => { const n = stepString(placed[i++].name); return `PRODUCT('${n}','${n}'`; });
  }
  return { text };
}

onmessage = async (e) => {
  const { id, op, parts } = e.data;
  try {
    await load();
    const sources = new Map(e.data.sources.map((s) => [s.id, s]));
    const placed = [], missing = [];
    for (const part of parts) {
      const p = place(part, sources);
      if (p) placed.push(p);
      else missing.push(part.name);
    }
    if (op === "export") {
      if (missing.length) throw new Error("這些零件找不到對應的實體：" + missing.join("、"));
      postMessage({ id, result: exportStep(placed) });
    } else {
      const solids = placed.filter((p) => p.solid);
      const skipped = [...missing, ...placed.filter((p) => !p.solid).map((p) => p.name)];
      postMessage({ id, result: { ...interference(solids, id), skipped } });
    }
  } catch (err) {
    postMessage({ id, error: String(err.message || err) });
  }
};
