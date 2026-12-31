// 在背景執行緒讀 STEP。函式庫放在本站 vendor/occt（不需要外部網路）。
const CDN = new URL("vendor/occt/", self.location.href).href;
let occt;

onmessage = async (e) => {
  const { id, buffer } = e.data;
  try {
    if (!occt) {
      importScripts(CDN + "occt-import-js.js");
      occt = occtimportjs({ locateFile: (f) => CDN + f });
    }
    const lib = await occt;
    const res = lib.ReadStepFile(new Uint8Array(buffer), {
      linearUnit: "millimeter",
      linearDeflectionType: "bounding_box_ratio",
      linearDeflection: 0.001,
      angularDeflection: 0.2,
    });
    if (!res.success || !res.meshes.length) throw new Error("讀不到任何實體");
    postMessage({ id, meshes: res.meshes });
  } catch (err) {
    occt = undefined;
    postMessage({ id, error: String(err.message || err) });
  }
};
