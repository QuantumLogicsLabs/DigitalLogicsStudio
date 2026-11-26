import { resolveAiBaseUrl } from "../config/apiConfig";

// Streaming client for BoolMentor (POST /ai/chat/stream, Server-Sent Events).
// Uses fetch rather than axios because axios can't expose a streamed body in
// the browser.

const IDLE_TIMEOUT_MS = 45000;
const UNREACHABLE_MESSAGE = "Could not reach BoolMentor. Check your connection and try again.";
const UNAUTHORIZED_MESSAGE = "Please log in to use BoolMentor.";
const TIMEOUT_MESSAGE = "BoolMentor took too long to respond. Please try again.";
const EMPTY_MESSAGE = "BoolMentor didn't send a reply. Please try again.";

/**
 * Incremental parser for a text/event-stream body. Feed it decoded text as it
 * arrives; it calls `onEvent` with each event's JSON `data` payload and skips
 * events whose data isn't valid JSON.
 */
export function createSseParser(onEvent) {
  let buffer = "";

  const dispatch = (block) => {
    const data = block
      .split("\n")
      .filter((line) => line.startsWith("data:"))
      .map((line) => line.slice(line.charAt(5) === " " ? 6 : 5))
      .join("\n");
    if (!data) return;

    let payload;
    try {
      payload = JSON.parse(data);
    } catch {
      return;
    }
    onEvent(payload);
  };

  return {
    push(chunk) {
      buffer = (buffer + chunk).replace(/\r\n/g, "\n");
      let boundary = buffer.indexOf("\n\n");
      while (boundary !== -1) {
        dispatch(buffer.slice(0, boundary));
        buffer = buffer.slice(boundary + 2);
        boundary = buffer.indexOf("\n\n");
      }
    },
    flush() {
      if (buffer.trim()) dispatch(buffer);
      buffer = "";
    },
  };
}

function isAbortError(error) {
  return error?.name === "AbortError";
}

async function readErrorMessage(response) {
  try {
    const body = await response.json();
    if (typeof body?.error === "string" && body.error) return body.error;
  } catch {
    // non-JSON error body
  }
  if (response.status === 401) return UNAUTHORIZED_MESSAGE;
  if (response.status === 429) return "Too many requests. Please wait a moment before asking again.";
  return `BoolMentor request failed (${response.status}). Please try again.`;
}

async function postJson(path, payload, signal) {
  try {
    return await fetch(`${resolveAiBaseUrl()}${path}`, {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json", Accept: "text/event-stream, application/json" },
      body: JSON.stringify(payload),
      signal,
    });
  } catch (error) {
    if (isAbortError(error)) throw error;
    throw new Error(UNREACHABLE_MESSAGE);
  }
}

/**
 * Sends a chat message and streams the reply.
 *
 * @param {object} options
 * @param {string} options.message
 * @param {object} [options.context]  learner context for the system prompt
 * @param {{role: "user"|"assistant", content: string}[]} [options.history]
 * @param {AbortSignal} [options.signal]  abort to stop generating
 * @param {(token: string, fullText: string) => void} [options.onToken]
 * @returns {Promise<{ reply: string, truncated: boolean }>} `truncated` is true
 *   when the model hit its token limit or the stream ended early.
 * @throws {Error} with a user-facing message; an AbortError if `signal` fired.
 */
export async function streamChatMessage({ message, context, history = [], signal, onToken }) {
  const controller = new AbortController();
  const forwardAbort = () => controller.abort();
  if (signal) {
    if (signal.aborted) controller.abort();
    else signal.addEventListener("abort", forwardAbort, { once: true });
  }

  let idleTimer = null;
  let timedOut = false;
  const resetIdleTimer = () => {
    clearTimeout(idleTimer);
    idleTimer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, IDLE_TIMEOUT_MS);
  };

  const payload = { message, context, history };

  try {
    resetIdleTimer();
    let response = await postJson("/chat/stream", payload, controller.signal);

    // An AI service without the streaming route: fall back to one response.
    if (response.status === 404 || response.status === 405) {
      response = await postJson("/chat", payload, controller.signal);
      if (!response.ok) throw new Error(await readErrorMessage(response));
      const data = await response.json().catch(() => null);
      const reply = typeof data?.reply === "string" ? data.reply.trim() : "";
      if (!reply) throw new Error(EMPTY_MESSAGE);
      onToken?.(reply, reply);
      return { reply, truncated: Boolean(data.truncated) };
    }

    if (!response.ok) throw new Error(await readErrorMessage(response));

    let reply = "";
    let finished = false;
    let truncated = false;
    let streamError = null;
    const parser = createSseParser((event) => {
      if (typeof event.token === "string") {
        reply += event.token;
        onToken?.(event.token, reply);
      } else if (event.error) {
        streamError = String(event.error);
      } else if (event.done) {
        finished = true;
        truncated = Boolean(event.truncated);
      }
    });

    if (response.body && typeof response.body.getReader === "function") {
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        resetIdleTimer();
        parser.push(decoder.decode(value, { stream: true }));
      }
      parser.push(decoder.decode());
    } else {
      parser.push(await response.text());
    }
    parser.flush();

    if (streamError) throw new Error(streamError);
    if (!reply.trim()) throw new Error(EMPTY_MESSAGE);
    return { reply, truncated: truncated || !finished };
  } catch (error) {
    if (timedOut) throw new Error(TIMEOUT_MESSAGE);
    throw error;
  } finally {
    clearTimeout(idleTimer);
    if (signal) signal.removeEventListener("abort", forwardAbort);
  }
}
