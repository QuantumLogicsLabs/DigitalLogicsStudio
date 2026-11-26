// ============================================================
// BoolMentorWidget — shared constants
// Pulled out of the component so config changes don't require
// touching component logic (Improvement Plan §2, §9).
// ============================================================

export const LEVEL_OPTIONS = [
  { value: "beginner", label: "Beginner" },
  { value: "intermediate", label: "Intermediate" },
  { value: "advanced", label: "Advanced" },
];

/**
 * Conversation starters for the welcome screen, tailored to the topic the
 * learner is on (or has picked in the Topic dropdown).
 */
export function buildQuickPrompts(topicLabel) {
  const topic = topicLabel || "this topic";
  return [
    { label: "Explain", text: `Explain ${topic} with a simple example` },
    { label: "Practice", text: `Give me a practice question on ${topic}` },
    { label: "Pitfalls", text: `What mistakes do students often make with ${topic}?` },
    { label: "Recap", text: `Summarize the key ideas of ${topic}` },
  ];
}

export const CONTINUE_PROMPT = "Continue from where you stopped.";

export const LEVEL_STORAGE_KEY = "bool-mentor-level";
export const COURSE_STORAGE_KEY = "bool-mentor-course";
export const TOPIC_STORAGE_KEY = "bool-mentor-topic";

// Max characters a user can send in a single message (Improvement Plan §7 —
// basic abuse/length guard on the client; the backend still enforces its
// own 4000-char limit independently).
export const MAX_MESSAGE_LENGTH = 2000;

/**
 * Cross-browser-safe id generator.
 *
 * `crypto.randomUUID()` is not available in Safari < 15.4, Firefox < 95, or
 * in non-HTTPS/non-secure contexts, and will throw a TypeError there. This
 * avoids the dependency entirely — good enough for client-only, non-crypto
 * message ids.
 */
export function generateId() {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}
