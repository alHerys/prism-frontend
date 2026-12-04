import { DomainError } from "../../shared/kernel/validation";
import { SESSION_END_REASONS } from "../../shared/kernel/session";
import type { SessionEndReason } from "../../shared/kernel/session";

/** One field the server refused, as listed in its error answer. */
export interface ServerIssue {
  code: string;
  field: string | null;
}

/**
 * A request the server refused, or one that never got an answer (`UNREACHABLE`). Adapters map
 * `code` to the words the page shows; `message` is the server's own text.
 */
export class ServerError extends DomainError {
  constructor(
    code: string,
    message: string,
    /** 0 when there was no answer. */
    public readonly status: number,
    public readonly issues: readonly ServerIssue[] = [],
  ) {
    super(code, message);
    this.name = "ServerError";
  }
}

export interface ServerRequest<T> {
  method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  /** A plain value is sent as JSON; bytes and form data are sent as they are. */
  body?: unknown;
  headers?: Record<string, string>;
  signal?: AbortSignal;
  /** Reads the answer into the frontend model; anything it throws becomes `INVALID_RESPONSE`. */
  read: (value: unknown) => T;
}

/** The one way PRISM's HTTP adapters talk to the backend. */
export interface HttpClient {
  request<T>(path: string, request: ServerRequest<T>): Promise<T>;
  /**
   * Sends a request whose answer the caller reads as it comes, such as an event stream. A refusal
   * throws as for `request`; an accepted answer is returned unread.
   */
  open(path: string, request: Omit<ServerRequest<unknown>, "read">): Promise<Response>;
}

const UNREACHABLE_MESSAGE = "Server PRISM tidak dapat dihubungi. Periksa koneksi lalu coba lagi.";
const INVALID_MESSAGE = "Jawaban server tidak dapat dibaca. Coba lagi.";
const LOST_MESSAGE = "Koneksi ke server terputus. Coba lagi.";
// Statuses the proxy in front of PRISM (Vercel, Railway's edge) answers with its own body when it
// loses the backend on the way, mid-upload included.
const PROXY_STATUSES = [502, 503, 504];
// PRISM's own error codes; a proxy's are numbers, or a number written as text.
const PRISM_CODE = /^[A-Z][A-Z0-9_]*$/;
// Shown where the refused command reports its failure, next to the "Sesi berakhir" dialog.
const SESSION_END_MESSAGES: Record<SessionEndReason, string> = {
  SESSION_EXPIRED: "Sesi berakhir. Masuk lagi, lalu ulangi.",
  ACCOUNT_INACTIVE: "Akun ini sudah nonaktif. Hubungi Admin PRISM.",
};

/** The connection was lost between the page and the server; `status` is the proxy's, else 0. */
export const lostConnection = (status = 0) => new ServerError("UNREACHABLE", LOST_MESSAGE, status);

function record(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function readIssues(value: unknown): ServerIssue[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item) => {
    const issue = record(item);
    if (!issue || typeof issue.code !== "string") return [];
    return [{ code: issue.code, field: typeof issue.field === "string" ? issue.field : null }];
  });
}

/**
 * Reads the server's error answer, `{ error: { code, message, issues } }`. A session that ended
 * may also answer `{ error_code }` (data-contracts §20.4).
 */
function readError(status: number, value: unknown, fromProxy = false): ServerError {
  const body = record(value);
  const error = record(body?.error);
  const code = typeof error?.code === "string" ? error.code : body?.error_code;
  const own = !fromProxy && typeof code === "string" && PRISM_CODE.test(code);
  // Not PRISM's answer: the connection was lost between the page and the server.
  if (!own && PROXY_STATUSES.includes(status)) return lostConnection(status);
  if (typeof code !== "string" || !code)
    return new ServerError("INVALID_RESPONSE", INVALID_MESSAGE, status);
  const message = typeof error?.message === "string" ? error.message : code;
  return new ServerError(code, message, status, readIssues(error?.issues));
}

function encode(body: unknown, headers: Record<string, string>): BodyInit | undefined {
  if (body === undefined) return undefined;
  if (
    body instanceof Blob ||
    body instanceof ArrayBuffer ||
    ArrayBuffer.isView(body) ||
    body instanceof FormData ||
    typeof body === "string"
  )
    return body as BodyInit;
  headers["Content-Type"] ??= "application/json";
  return JSON.stringify(body);
}

/**
 * Sends every request under `baseUrl` with the session cookie. A refused request throws a
 * `ServerError`; a session that ended is also told to `onSessionEnd`, so the page opens the
 * existing "Sesi berakhir" dialog or returns to Masuk.
 */
export function createHttpClient({
  baseUrl = "/api",
  request = (input, init) => fetch(input, init),
  onSessionEnd = () => {},
}: {
  baseUrl?: string;
  request?: (input: string, init: RequestInit) => Promise<Response>;
  onSessionEnd?: (reason: SessionEndReason) => void;
} = {}): HttpClient {
  const base = baseUrl.replace(/\/$/, "");
  async function send(
    path: string,
    { method = "GET", body, headers = {}, signal }: Omit<ServerRequest<unknown>, "read">,
  ) {
    const sent = { Accept: "application/json", ...headers };
    try {
      return await request(`${base}/${path.replace(/^\//, "")}`, {
        method,
        headers: sent,
        body: encode(body, sent),
        credentials: "include",
        signal,
      });
    } catch (error) {
      // A cancelled request is the caller's choice, not a lost connection.
      if (signal?.aborted) throw error;
      throw new ServerError("UNREACHABLE", UNREACHABLE_MESSAGE, 0);
    }
  }
  /** The refusal a response that is not ok carries; a session that ended is told first. */
  function refusal(response: Response, readable: boolean, value: unknown) {
    // Vercel names its own failures in a header, whatever its body says.
    const fromProxy = response.headers.has("x-vercel-error");
    const error = readError(response.status, readable ? value : null, fromProxy);
    if ((SESSION_END_REASONS as readonly string[]).includes(error.code)) {
      const reason = error.code as SessionEndReason;
      onSessionEnd(reason);
      return new ServerError(reason, SESSION_END_MESSAGES[reason], error.status);
    }
    return error;
  }
  async function answer(response: Response) {
    const text = await response.text().catch(() => null);
    let value: unknown = undefined;
    let readable = text !== null;
    if (text)
      try {
        value = JSON.parse(text);
      } catch {
        readable = false;
      }
    return { value, readable };
  }
  return {
    async request(path, { read, ...options }) {
      const once = async () => {
        const response = await send(path, options);
        const { value, readable } = await answer(response);
        if (!response.ok) throw refusal(response, readable, value);
        return { response, value, readable };
      };
      let answered: Awaited<ReturnType<typeof once>>;
      try {
        answered = await once();
      } catch (error) {
        // Reading is safe to ask again once: a lost connection often comes back at once. A change
        // is not sent twice by itself.
        const safe = (options.method ?? "GET") === "GET" && !options.signal?.aborted;
        if (!safe || !(error instanceof ServerError) || error.code !== "UNREACHABLE") throw error;
        answered = await once();
      }
      const { response, value, readable } = answered;
      if (!readable) throw new ServerError("INVALID_RESPONSE", INVALID_MESSAGE, response.status);
      try {
        return read(value);
      } catch {
        throw new ServerError("INVALID_RESPONSE", INVALID_MESSAGE, response.status);
      }
    },
    async open(path, options) {
      const response = await send(path, options);
      if (response.ok) return response;
      const { value, readable } = await answer(response);
      throw refusal(response, readable, value);
    },
  };
}

/**
 * What the Evaluator reads when the team's data could not be read from the server, in the client's
 * own words. Nothing when the session ended: the "Sesi berakhir" dialog already tells.
 */
export function loadFailureMessage(error: unknown): string | undefined {
  if (error instanceof ServerError) {
    if ((SESSION_END_REASONS as readonly string[]).includes(error.code)) return undefined;
    // A 5xx answer that is not PRISM's own, as from a proxy, is not the Evaluator's to read.
    if (error.code === "INVALID_RESPONSE" && error.status < 500) return INVALID_MESSAGE;
  }
  return UNREACHABLE_MESSAGE;
}
