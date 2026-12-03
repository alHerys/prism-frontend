/** One message of a `text/event-stream` answer. */
export interface StreamMessage {
  event: string;
  data: string;
}

/**
 * The messages of an event stream as they arrive, by the rules of the HTML standard: lines end in
 * CR, LF or CRLF, a blank line ends a message, a line starting with ":" is a comment (a ping), and
 * `data` lines are joined with LF. A message without `data` is skipped.
 */
export async function* streamMessages(
  body: ReadableStream<Uint8Array>,
): AsyncGenerator<StreamMessage> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let finished = false;
  let buffer = "";
  let event = "";
  let data: string[] = [];
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) {
        finished = true;
        return;
      }
      buffer += decoder.decode(value, { stream: true });
      for (;;) {
        const end = buffer.search(/\r\n|\r|\n/);
        // A CR at the end of a chunk may be followed by the LF of the same line ending.
        if (end < 0 || (end === buffer.length - 1 && buffer[end] === "\r")) break;
        const line = buffer.slice(0, end);
        buffer = buffer.slice(end + (buffer.startsWith("\r\n", end) ? 2 : 1));
        if (line === "") {
          if (data.length) yield { event: event || "message", data: data.join("\n") };
          event = "";
          data = [];
          continue;
        }
        if (line.startsWith(":")) continue;
        const colon = line.indexOf(":");
        const field = colon < 0 ? line : line.slice(0, colon);
        const raw = colon < 0 ? "" : line.slice(colon + 1);
        const text = raw.startsWith(" ") ? raw.slice(1) : raw;
        if (field === "event") event = text;
        else if (field === "data") data.push(text);
      }
    }
  } finally {
    // A caller that stops listening early closes the answer.
    if (!finished) await reader.cancel().catch(() => undefined);
  }
}
