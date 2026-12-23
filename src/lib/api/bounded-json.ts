// Bound bytes read, including chunked requests and decompressed responses.
export async function boundedText(message: Request | Response, maximum: number): Promise<string> {
  const reader = message.body?.getReader();
  if (!reader) throw new SyntaxError("Missing body");
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let bytes = 0;
  let text = "";
  try {
    for (;;) {
      const part = await reader.read();
      if (part.done) return text + decoder.decode();
      bytes += part.value.byteLength;
      if (bytes > maximum) throw new RangeError("Body too large");
      text += decoder.decode(part.value, { stream: true });
    }
  } catch (error) {
    void reader.cancel().catch(() => undefined);
    throw error;
  } finally {
    reader.releaseLock();
  }
}
export async function requestJson(request: Request): Promise<unknown> {
  return JSON.parse(await boundedText(request, 32768));
}
