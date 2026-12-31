// 零件清單（BOM）轉 CSV。

/** 由三角網格估算體積（封閉實體才有意義）。 */
export function meshVolume(geometry) {
  const p = geometry.attributes.position.array, index = geometry.index.array;
  let six = 0;
  for (let i = 0; i < index.length; i += 3) {
    const [a, b, c] = [index[i] * 3, index[i + 1] * 3, index[i + 2] * 3];
    six += p[a] * (p[b + 1] * p[c + 2] - p[b + 2] * p[c + 1])
      - p[a + 1] * (p[b] * p[c + 2] - p[b + 2] * p[c])
      + p[a + 2] * (p[b] * p[c + 1] - p[b + 1] * p[c]);
  }
  return Math.abs(six / 6);
}

const cell = (value) => {
  let s = String(value);
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; // 避免試算表當成公式
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

/**
 * items: [{ key, name, file, size:[x,y,z], volume, step }]
 * 相同 key（同一個來源實體）合併計數。開頭加 BOM 讓 Excel 正確顯示中文。
 */
export function bomCsv(items) {
  const rows = new Map();
  for (const item of items) {
    const row = rows.get(item.key) ?? { ...item, qty: 0, names: [], steps: new Set() };
    row.qty++;
    row.names.push(item.name);
    if (item.step) row.steps.add(item.step);
    rows.set(item.key, row);
  }
  const table = [["項次", "零件名稱", "數量", "來源檔案", "尺寸X(mm)", "尺寸Y(mm)", "尺寸Z(mm)", "單件體積(mm³，估算)", "組裝步驟", "各件名稱"]];
  [...rows.values()].forEach((r, i) => table.push([
    i + 1, r.name, r.qty, r.file, ...r.size.map((v) => v.toFixed(2)), r.volume.toFixed(1),
    [...r.steps].sort((a, b) => a - b).join("、"), r.names.join("、"),
  ]));
  return "\ufeff" + table.map((r) => r.map(cell).join(",")).join("\r\n") + "\r\n";
}
