/** 逐行讀取 NDJSON 串流，每解析出一個物件就呼叫 onEvent。前後端共用、不依賴 server-only。 */
export async function readNdjson<T>(body: ReadableStream<Uint8Array>, onEvent: (e: T) => void) {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true }); // stream: 中文字被切在兩個 chunk 時不會亂碼
    const lines = buffer.split("\n");
    buffer = lines.pop() ?? ""; // 最後一段可能還沒收完整
    for (const line of lines) if (line.trim()) onEvent(JSON.parse(line) as T);
  }
  if (buffer.trim()) onEvent(JSON.parse(buffer) as T);
}
