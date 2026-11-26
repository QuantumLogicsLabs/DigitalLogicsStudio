// ============================================================
// BoolMentorWidget — conversation memory helpers
// ============================================================

// Turns sent to the backend with each question (the server also caps this).
export const HISTORY_MESSAGE_LIMIT = 12;
// Messages kept in sessionStorage so a page reload doesn't wipe the chat.
const MAX_STORED_MESSAGES = 40;
const STORAGE_PREFIX = "bool-mentor-messages";

/**
 * Builds the `history` payload from the widget's message list: completed
 * question → answer pairs only, so failed sends, errors and in-flight replies
 * never reach the model.
 */
export function buildChatHistory(messages, limit = HISTORY_MESSAGE_LIMIT) {
  const turns = [];
  for (let i = 0; i < messages.length - 1; i += 1) {
    const question = messages[i];
    const answer = messages[i + 1];
    if (
      question.role === "user" &&
      answer.role === "bot" &&
      !answer.streaming &&
      !answer.failed &&
      typeof answer.text === "string" &&
      answer.text.trim()
    ) {
      turns.push({ role: "user", content: question.text }, { role: "assistant", content: answer.text });
      i += 1;
    }
  }
  return turns.slice(-limit);
}

/** Per-account key, so a different login in the same tab gets a fresh chat. */
export function messagesStorageKey(userId) {
  return `${STORAGE_PREFIX}:${userId || "guest"}`;
}

function getSessionStorage() {
  try {
    return typeof window !== "undefined" ? window.sessionStorage : null;
  } catch {
    return null;
  }
}

export function loadStoredMessages(key) {
  const storage = getSessionStorage();
  if (!storage) return [];
  try {
    const parsed = JSON.parse(storage.getItem(key) || "[]");
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (m) =>
          m &&
          typeof m.id === "string" &&
          typeof m.text === "string" &&
          (m.role === "user" || m.role === "bot"),
      )
      .slice(-MAX_STORED_MESSAGES);
  } catch {
    return [];
  }
}

export function saveStoredMessages(key, messages) {
  const storage = getSessionStorage();
  if (!storage) return;
  try {
    const persistable = messages
      .filter((m) => (m.role === "user" || m.role === "bot") && !m.streaming)
      .slice(-MAX_STORED_MESSAGES)
      .map(({ id, role, text, timestamp, stopped, truncated, failed }) => ({
        id,
        role,
        text,
        timestamp,
        stopped,
        truncated,
        failed,
      }));
    if (persistable.length) storage.setItem(key, JSON.stringify(persistable));
    else storage.removeItem(key);
  } catch {
    // Storage full or blocked — the chat still works, it just won't persist.
  }
}
