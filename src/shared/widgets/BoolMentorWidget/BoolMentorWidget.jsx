import React, {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from "react";
import { MessageCircle, Minus, Send, Square, Trash2 } from "lucide-react";
import { useAuth } from "../../../auth/context/AuthContext";
import { streamChatMessage } from "../../services/aiStream";
import {
  COAL_TOPIC_OPTIONS,
  DLD_TOPIC_OPTIONS,
  courseFromPath,
  topicFromPath,
} from "../../utils/topicFromPath";
import "./BoolMentorWidget.css";
import { CopyButton, renderChatMessage } from "./formatChatMessage";
import {
  CONTINUE_PROMPT,
  COURSE_STORAGE_KEY,
  LEVEL_OPTIONS,
  LEVEL_STORAGE_KEY,
  MAX_MESSAGE_LENGTH,
  TOPIC_STORAGE_KEY,
  buildQuickPrompts,
  generateId,
} from "./BoolMentorWidget.constants";
import {
  buildChatHistory,
  loadStoredMessages,
  messagesStorageKey,
  saveStoredMessages,
} from "./chatSession";

// How close (px) to the bottom counts as "following" the conversation. While
// following, new tokens keep the view pinned to the latest text; scrolling up
// to re-read something stops the auto-scroll.
const STICK_TO_BOTTOM_THRESHOLD = 80;

function getDefaultTopicForCourse(course) {
  return course === "coal"
    ? COAL_TOPIC_OPTIONS[0].value
    : DLD_TOPIC_OPTIONS[0].value;
}

function isTopicValidForCourse(topic, course) {
  const options = course === "coal" ? COAL_TOPIC_OPTIONS : DLD_TOPIC_OPTIONS;
  return options.some((option) => option.value === topic);
}

function formatTimestamp(timestamp) {
  if (!timestamp) return "";
  try {
    return new Date(timestamp).toLocaleTimeString([], {
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return "";
  }
}

/**
 * Small animated bot face used both on the closed launcher button and as the
 * panel-header avatar. Eyes blink and the arm gives a little wave on a loop —
 * all driven by CSS keyframes (see BoolMentorWidget.css) so there's no JS
 * timer to manage. Pass `small` to use the compact size that fits the
 * header avatar slot.
 */
const BotFaceIcon = React.memo(function BotFaceIcon({ small = false, className = "" }) {
  const gradientId = useId();
  const sizeClass = small ? " bool-mentor-bot-face--sm" : "";

  return (
    <span className={`bool-mentor-bot-face${sizeClass}${className ? ` ${className}` : ""}`} aria-hidden="true">
      <svg viewBox="0 0 64 64" className="bool-mentor-bot-svg">
        <defs>
          <linearGradient id={gradientId} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#a78bfa" />
            <stop offset="100%" stopColor="#6d28d9" />
          </linearGradient>
        </defs>

        {/* antenna */}
        <line
          x1="32"
          y1="10"
          x2="32"
          y2="4"
          className="bool-mentor-bot-antenna"
          strokeWidth="2.5"
          strokeLinecap="round"
        />
        <circle cx="32" cy="4" r="2.6" className="bool-mentor-bot-antenna-dot" />

        {/* head */}
        <rect
          x="14"
          y="12"
          width="36"
          height="30"
          rx="10"
          className="bool-mentor-bot-head"
          fill={`url(#${gradientId})`}
        />

        {/* eyes */}
        <g className="bool-mentor-bot-eyes">
          <ellipse cx="25" cy="27" rx="3.2" ry="4" className="bool-mentor-bot-eye" />
          <ellipse cx="39" cy="27" rx="3.2" ry="4" className="bool-mentor-bot-eye" />
        </g>

        {/* smile */}
        <path
          d="M24 34 Q32 39 40 34"
          className="bool-mentor-bot-mouth"
          fill="none"
          strokeWidth="2.4"
          strokeLinecap="round"
        />

        {/* waving arm */}
        <g className="bool-mentor-bot-arm">
          <path d="M48 30 Q56 28 58 20" strokeWidth="3" strokeLinecap="round" />
          <circle cx="58" cy="18" r="3.4" className="bool-mentor-bot-hand" />
        </g>
      </svg>
    </span>
  );
});
BotFaceIcon.displayName = "BotFaceIcon";

const HeaderActions = React.memo(function HeaderActions({ onClear, onMinimize }) {
  return (
    <div className="bool-mentor-panel__actions">
      <button
        type="button"
        className="bool-mentor-panel__icon-btn"
        onClick={onClear}
        aria-label="Clear chat"
        title="Clear chat"
      >
        <Trash2 size={15} />
      </button>
      <button
        type="button"
        className="bool-mentor-panel__icon-btn"
        onClick={onMinimize}
        aria-label="Minimize chat"
        title="Minimize"
      >
        <Minus size={15} />
      </button>
    </div>
  );
});
HeaderActions.displayName = "HeaderActions";

const PanelHeader = React.memo(function PanelHeader({ onClear, onMinimize }) {
  return (
    <header className="bool-mentor-panel__header">
      <BotFaceIcon small className="bool-mentor-panel__avatar" />
      <div className="bool-mentor-panel__title-wrap">
        <h2 className="bool-mentor-panel__title">BoolMentor</h2>
        <p className="bool-mentor-panel__subtitle">
          Digital Logic (DLD) &amp; Computer Organization &amp; Assembly
        </p>
      </div>
      <HeaderActions onClear={onClear} onMinimize={onMinimize} />
    </header>
  );
});
PanelHeader.displayName = "PanelHeader";

const PanelControls = React.memo(function PanelControls({
  level,
  onLevelChange,
  selectedCourse,
  onCourseChange,
  selectedTopic,
  onTopicChange,
  topicOptions,
}) {
  return (
    <div className="bool-mentor-panel__controls">
      <div className="bool-mentor-panel__control">
        <label htmlFor="bool-mentor-level">Level</label>
        <select
          id="bool-mentor-level"
          className="bool-mentor-panel__select"
          value={level}
          onChange={onLevelChange}
        >
          {LEVEL_OPTIONS.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      </div>
      <div className="bool-mentor-panel__control">
        <label htmlFor="bool-mentor-course">Course</label>
        <select
          id="bool-mentor-course"
          className="bool-mentor-panel__select"
          value={selectedCourse}
          onChange={onCourseChange}
        >
          <option value="dld">DLD</option>
          <option value="coal">COAL</option>
        </select>
      </div>
      <div className="bool-mentor-panel__control">
        <label htmlFor="bool-mentor-topic">Topic</label>
        <select
          id="bool-mentor-topic"
          className="bool-mentor-panel__select"
          value={selectedTopic}
          onChange={onTopicChange}
        >
          {topicOptions.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      </div>
    </div>
  );
});
PanelControls.displayName = "PanelControls";

const ChatMessageItem = React.memo(function ChatMessageItem({ message, onRetry, onContinue, canContinue }) {
  if (message.role === "typing") {
    return (
      <div className="bool-mentor-msg bool-mentor-msg--bot">
        <div className="bool-mentor-msg__bubble">
          <span className="bool-mentor-typing" aria-label="BoolMentor is typing">
            <span />
            <span />
            <span />
          </span>
        </div>
      </div>
    );
  }

  const isUser = message.role === "user";
  const isError = message.role === "error";
  const isBot = !isUser && !isError;
  const isIncomplete = isBot && !message.streaming && (message.stopped || message.truncated);

  return (
    <div
      className={`bool-mentor-msg ${isUser ? "bool-mentor-msg--user" : "bool-mentor-msg--bot"}${isError ? " bool-mentor-msg--error" : ""}`}
    >
      {isUser && (
        <div className="bool-mentor-msg__avatar" aria-hidden="true">
          👤
        </div>
      )}
      <div
        className={`bool-mentor-msg__bubble${message.streaming ? " bool-mentor-msg__bubble--streaming" : ""}`}
        aria-busy={message.streaming ? "true" : undefined}
      >
        {isBot ? renderChatMessage(message.text) : message.text}

        {/* Retry affordance on failed sends, using the stored original prompt
            so the user doesn't have to retype it. */}
        {isError && message.originalText && (
          <button
            type="button"
            className="bool-mentor-msg__retry"
            onClick={() => onRetry(message.originalText)}
          >
            ↻ Retry
          </button>
        )}

        {isIncomplete && (
          <p className="bool-mentor-msg__note">
            {message.stopped ? "Stopped." : "This answer was cut off."}
            {canContinue && (
              <button type="button" className="bool-mentor-msg__continue" onClick={onContinue}>
                Continue
              </button>
            )}
          </p>
        )}

        {!isError && !message.streaming && (
          <div className="bool-mentor-msg__meta">
            {message.timestamp && (
              <span className="bool-mentor-msg__time">{formatTimestamp(message.timestamp)}</span>
            )}
            {isBot && message.text && <CopyButton text={message.text} label="Copy answer" />}
          </div>
        )}
      </div>
    </div>
  );
});
ChatMessageItem.displayName = "ChatMessageItem";

const SendButton = React.memo(function SendButton({ disabled }) {
  return (
    <button
      type="submit"
      className="bool-mentor-panel__send"
      disabled={disabled}
      aria-label="Send message"
    >
      <Send size={18} />
    </button>
  );
});
SendButton.displayName = "SendButton";

const StopButton = React.memo(function StopButton({ onStop }) {
  return (
    <button
      type="button"
      className="bool-mentor-panel__send bool-mentor-panel__send--stop"
      onClick={onStop}
      aria-label="Stop generating"
      title="Stop generating"
    >
      <Square size={14} fill="currentColor" />
    </button>
  );
});
StopButton.displayName = "StopButton";

const BrandFooter = React.memo(function BrandFooter() {
  return (
    <p className="bool-mentor-panel__brand">
      <MessageCircle size={11} style={{ verticalAlign: "middle", marginRight: 4 }} />
      Digital Logic Studio · DLD &amp; COAL · AI Assistant
    </p>
  );
});
BrandFooter.displayName = "BrandFooter";

const ChatInput = React.memo(
  React.forwardRef(function ChatInput({ onSendMessage, onStop, isSending }, ref) {
    const [input, setInput] = useState("");
    const textareaRef = useRef(null);

    // Merge the forwarded ref with our own local ref so we can both expose
    // focus() to the parent and auto-resize the textarea ourselves.
    const setRefs = useCallback(
      (node) => {
        textareaRef.current = node;
        if (typeof ref === "function") ref(node);
        else if (ref) ref.current = node;
      },
      [ref],
    );

    // Auto-resize the textarea as the user types instead of scrolling inside
    // a fixed-height box.
    useEffect(() => {
      const node = textareaRef.current;
      if (!node) return;
      node.style.height = "auto";
      node.style.height = `${Math.min(node.scrollHeight, 140)}px`;
    }, [input]);

    const trySend = useCallback(() => {
      const trimmed = input.trim();
      if (trimmed && !isSending && trimmed.length <= MAX_MESSAGE_LENGTH) {
        onSendMessage(trimmed);
        setInput("");
      }
    }, [input, onSendMessage, isSending]);

    const handleSubmit = useCallback(
      (event) => {
        event.preventDefault();
        trySend();
      },
      [trySend],
    );

    const handleKeyDown = useCallback(
      (event) => {
        if (event.key === "Enter" && !event.shiftKey) {
          event.preventDefault();
          trySend();
        }
      },
      [trySend],
    );

    const isOverLimit = input.length > MAX_MESSAGE_LENGTH;
    const isSendDisabled = !input.trim() || isOverLimit;

    // The textarea stays editable while a reply streams so the next question
    // can be drafted; sending waits until the current reply finishes.
    return (
      <form onSubmit={handleSubmit}>
        <div className="bool-mentor-panel__input-row">
          <textarea
            ref={setRefs}
            className="bool-mentor-panel__input"
            rows={1}
            value={input}
            onChange={(event) => setInput(event.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Ask about DLD, COAL, circuits, or assembly…"
            aria-label="Chat message"
            maxLength={MAX_MESSAGE_LENGTH + 200}
          />
          {isSending ? <StopButton onStop={onStop} /> : <SendButton disabled={isSendDisabled} />}
        </div>
        {input.length > MAX_MESSAGE_LENGTH * 0.8 && (
          <div
            className={`bool-mentor-panel__char-count${isOverLimit ? " bool-mentor-panel__char-count--warn" : ""}`}
          >
            {input.length} / {MAX_MESSAGE_LENGTH}
          </div>
        )}
      </form>
    );
  }),
);
ChatInput.displayName = "ChatInput";

function BoolMentorWidgetInner({ user, storageKey }) {
  const messagesContainerRef = useRef(null);
  const inputRef = useRef(null);
  const launcherRef = useRef(null);
  const hasInitializedRef = useRef(false);
  const stickToBottomRef = useRef(true);
  const abortRef = useRef(null);
  const inFlightRef = useRef(false);
  // Bumped by "Clear chat" so a reply that is still finishing can tell its
  // conversation is gone and must not write into the new one.
  const conversationRef = useRef(0);

  const [isOpen, setIsOpen] = useState(false);
  const [messages, setMessages] = useState(() => loadStoredMessages(storageKey));
  const messagesRef = useRef(messages);
  const [isSending, setIsSending] = useState(false);
  const [recentTopics, setRecentTopics] = useState([]);
  const [level, setLevel] = useState(() => {
    if (typeof window === "undefined") return "intermediate";
    return window.localStorage.getItem(LEVEL_STORAGE_KEY) || "intermediate";
  });
  const [selectedCourse, setSelectedCourse] = useState(() => {
    if (typeof window === "undefined") return "dld";
    return window.localStorage.getItem(COURSE_STORAGE_KEY) || "dld";
  });
  const [selectedTopic, setSelectedTopic] = useState(() => {
    if (typeof window === "undefined") return "boolean-algebra";
    return window.localStorage.getItem(TOPIC_STORAGE_KEY) || "boolean-algebra";
  });

  const topicOptions = selectedCourse === "coal" ? COAL_TOPIC_OPTIONS : DLD_TOPIC_OPTIONS;
  const topicLabel = topicOptions.find((option) => option.value === selectedTopic)?.label;
  const quickPrompts = useMemo(() => buildQuickPrompts(topicLabel), [topicLabel]);
  const courseTagClass = selectedCourse === "coal" ? "coal" : "dld";

  const learnerName = user?.name?.trim() || "Learner";

  useEffect(() => {
    if (hasInitializedRef.current) return;
    hasInitializedRef.current = true;

    const currentPath = typeof window !== "undefined" ? window.location.pathname : "";
    const pathCourse = courseFromPath(currentPath);
    const pathTopic = topicFromPath(currentPath);

    if (pathCourse) setSelectedCourse(pathCourse);
    if (pathTopic) setSelectedTopic(pathTopic);
  }, []);

  useEffect(() => {
    window.localStorage.setItem(LEVEL_STORAGE_KEY, level);
  }, [level]);

  useEffect(() => {
    window.localStorage.setItem(COURSE_STORAGE_KEY, selectedCourse);
  }, [selectedCourse]);

  useEffect(() => {
    window.localStorage.setItem(TOPIC_STORAGE_KEY, selectedTopic);
  }, [selectedTopic]);

  useEffect(() => {
    messagesRef.current = messages;
  }, [messages]);

  // Persist the conversation for this tab, skipping the per-token updates
  // while a reply is streaming.
  useEffect(() => {
    if (messages.some((m) => m.streaming || m.role === "typing")) return;
    saveStoredMessages(storageKey, messages);
  }, [messages, storageKey]);

  // Stop any in-flight reply if the widget unmounts (e.g. account switch).
  useEffect(() => () => abortRef.current?.abort(), []);

  useEffect(() => {
    if (!isOpen || !stickToBottomRef.current) return;
    const container = messagesContainerRef.current;
    if (container) container.scrollTop = container.scrollHeight;
  }, [messages, isOpen]);

  const handleMessagesScroll = useCallback(() => {
    const container = messagesContainerRef.current;
    if (!container) return;
    const distanceFromBottom = container.scrollHeight - container.scrollTop - container.clientHeight;
    stickToBottomRef.current = distanceFromBottom < STICK_TO_BOTTOM_THRESHOLD;
  }, []);

  useEffect(() => {
    setRecentTopics((prev) => {
      if (prev[0] === selectedTopic) return prev;
      const next = [selectedTopic, ...prev.filter((topic) => topic !== selectedTopic)];
      return next.slice(0, 3);
    });
  }, [selectedTopic]);

  // Auto-focus the input as soon as the panel opens, instead of leaving
  // focus on the (now hidden) launcher button.
  useEffect(() => {
    if (isOpen) {
      requestAnimationFrame(() => {
        inputRef.current?.focus();
      });
    }
  }, [isOpen]);

  // Escape closes the panel, same as clicking Minimize.
  useEffect(() => {
    if (!isOpen) return undefined;
    const handleKeyDown = (event) => {
      if (event.key === "Escape") {
        setIsOpen(false);
      }
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [isOpen]);

  const handleLevelChange = useCallback((event) => {
    setLevel(event.target.value);
  }, []);

  const handleTopicChange = useCallback((event) => {
    setSelectedTopic(event.target.value);
  }, []);

  const handleCourseChange = useCallback(
    (event) => {
      const nextCourse = event.target.value;
      setSelectedCourse(nextCourse);
      if (!isTopicValidForCourse(selectedTopic, nextCourse)) {
        setSelectedTopic(getDefaultTopicForCourse(nextCourse));
      }
    },
    [selectedTopic],
  );

  const handleOpen = useCallback(() => {
    stickToBottomRef.current = true;
    setIsOpen(true);
  }, []);

  // Restore focus to the launcher button once the panel closes, so keyboard
  // users land back where they started instead of losing their place.
  const handleMinimize = useCallback(() => {
    setIsOpen(false);
    setTimeout(() => {
      launcherRef.current?.focus();
    }, 0);
  }, []);

  const buildContext = useMemo(
    () => ({
      name: learnerName,
      currentCourse: selectedCourse === "coal" ? "COAL" : "DLS",
      currentTopic: selectedTopic,
      recentTopics,
      learnerLevel: level,
      difficulty: level,
    }),
    [learnerName, selectedCourse, selectedTopic, recentTopics, level],
  );

  const sendMessage = useCallback(
    async (text) => {
      const trimmed = text.trim().slice(0, MAX_MESSAGE_LENGTH);
      if (!trimmed || inFlightRef.current) return;

      const conversation = conversationRef.current;
      const isCurrent = () => conversationRef.current === conversation;
      const history = buildChatHistory(messagesRef.current);
      const typingId = generateId();
      const botId = generateId();
      const startedAt = Date.now();

      inFlightRef.current = true;
      stickToBottomRef.current = true;
      setIsSending(true);
      setMessages((prev) => [
        ...prev,
        { id: generateId(), role: "user", text: trimmed, timestamp: startedAt },
        { id: typingId, role: "typing" },
      ]);

      const finish = () => {
        inFlightRef.current = false;
        setIsSending(false);
      };

      // Online/offline guard so a network drop gives a clear message instead
      // of a generic fetch failure.
      if (typeof navigator !== "undefined" && navigator.onLine === false) {
        setMessages((prev) =>
          prev
            .filter((message) => message.id !== typingId)
            .concat({
              id: generateId(),
              role: "error",
              text: "You're offline. Reconnect and try again.",
              originalText: trimmed,
            }),
        );
        finish();
        return;
      }

      const controller = new AbortController();
      abortRef.current = controller;
      let partial = "";
      let frame = null;

      // Replaces the typing indicator with the bot message on first write,
      // then updates it in place.
      const writeBot = (fields) => {
        if (!isCurrent()) return;
        setMessages((prev) => {
          const bot = { id: botId, role: "bot", text: partial, timestamp: startedAt, streaming: true, ...fields };
          if (prev.some((message) => message.id === botId)) {
            return prev.map((message) => (message.id === botId ? bot : message));
          }
          return prev.filter((message) => message.id !== typingId).concat(bot);
        });
      };

      const cancelFrame = () => {
        if (frame !== null) {
          cancelAnimationFrame(frame);
          frame = null;
        }
      };

      try {
        const { reply, truncated } = await streamChatMessage({
          message: trimmed,
          context: buildContext,
          history,
          signal: controller.signal,
          onToken: (_token, fullText) => {
            partial = fullText;
            // Batch token updates to one render per animation frame.
            if (frame === null) {
              frame = requestAnimationFrame(() => {
                frame = null;
                writeBot();
              });
            }
          },
        });
        cancelFrame();
        partial = reply;
        writeBot({ streaming: false, truncated });
      } catch (error) {
        cancelFrame();
        if (!isCurrent()) return;

        if (controller.signal.aborted) {
          // Stopped by the learner: keep whatever arrived.
          if (partial.trim()) {
            writeBot({ streaming: false, stopped: true });
          } else {
            setMessages((prev) => prev.filter((message) => message.id !== typingId && message.id !== botId));
          }
          return;
        }

        const errorMessage = {
          id: generateId(),
          role: "error",
          text: error?.message || "Could not reach BoolMentor. Please try again.",
          originalText: trimmed,
        };
        // Keep any text that already arrived (marked failed so it isn't sent
        // back as history), then the error with its Retry button.
        const partialBot = partial.trim()
          ? [{ id: botId, role: "bot", text: partial, timestamp: startedAt, failed: true }]
          : [];
        setMessages((prev) =>
          prev
            .filter((message) => message.id !== typingId && message.id !== botId)
            .concat(partialBot, errorMessage),
        );
      } finally {
        if (abortRef.current === controller) abortRef.current = null;
        if (isCurrent()) finish();
      }
    },
    [buildContext],
  );

  const stopGenerating = useCallback(() => {
    abortRef.current?.abort();
  }, []);

  const continueAnswer = useCallback(() => {
    sendMessage(CONTINUE_PROMPT);
  }, [sendMessage]);

  const clearChat = useCallback(() => {
    conversationRef.current += 1;
    abortRef.current?.abort();
    abortRef.current = null;
    inFlightRef.current = false;
    setIsSending(false);
    setMessages([]);
    inputRef.current?.focus();
  }, []);

  // This is a client-only widget, so skip rendering entirely on the server
  // rather than relying on a separate isPrerendering() helper whose
  // server/client behaviour could drift and cause a hydration mismatch.
  if (typeof window === "undefined") {
    return null;
  }

  if (!isOpen) {
    return (
      <button
        ref={launcherRef}
        type="button"
        className="bool-mentor-launcher"
        onClick={handleOpen}
        aria-label="Open BoolMentor chat"
        aria-expanded="false"
        title="BoolMentor"
      >
        <BotFaceIcon />
      </button>
    );
  }

  const showWelcome = messages.length === 0;
  const lastMessage = messages[messages.length - 1];

  return (
    <section className="bool-mentor-panel" aria-label="BoolMentor Chat" aria-hidden="false">
      <PanelHeader onClear={clearChat} onMinimize={handleMinimize} />

      <PanelControls
        level={level}
        onLevelChange={handleLevelChange}
        selectedCourse={selectedCourse}
        onCourseChange={handleCourseChange}
        selectedTopic={selectedTopic}
        onTopicChange={handleTopicChange}
        topicOptions={topicOptions}
      />

      {/* Announce new messages to screen readers as they arrive. */}
      <div
        ref={messagesContainerRef}
        className="bool-mentor-panel__messages"
        role="log"
        aria-live="polite"
        aria-atomic="false"
        onScroll={handleMessagesScroll}
      >
        {showWelcome && (
          <>
            <div className="bool-mentor-welcome">
              <p>
                Hi{user?.name ? ` ${user.name}` : ""}! Ask me anything about <strong>DLD</strong> (digital
                logic) or <strong>COAL</strong> (computer organization &amp; assembly). I remember the
                conversation, so follow-up questions work too.
              </p>
            </div>
            <div className="bool-mentor-quick-prompts">
              <span className="bool-mentor-quick-prompts__label">
                Start with {topicLabel || "a quick prompt"}
              </span>
              <div className="bool-mentor-quick-prompts__grid">
                {quickPrompts.map((prompt) => (
                  <button
                    key={prompt.label}
                    type="button"
                    className="bool-mentor-quick-prompt"
                    onClick={() => sendMessage(prompt.text)}
                    disabled={isSending}
                  >
                    <span className={`bool-mentor-prompt-tag bool-mentor-prompt-tag--${courseTagClass}`}>
                      {prompt.label}
                    </span>
                    {prompt.text}
                  </button>
                ))}
              </div>
            </div>
          </>
        )}

        {messages.map((message) => (
          <ChatMessageItem
            key={message.id}
            message={message}
            onRetry={sendMessage}
            onContinue={continueAnswer}
            canContinue={message === lastMessage && !isSending}
          />
        ))}
      </div>

      <footer className="bool-mentor-panel__footer">
        <ChatInput
          ref={inputRef}
          onSendMessage={sendMessage}
          onStop={stopGenerating}
          isSending={isSending}
        />
        <BrandFooter />
      </footer>
    </section>
  );
}

BoolMentorWidgetInner.displayName = "BoolMentorWidgetInner";

/**
 * Keyed by account so signing in or out starts from that account's own saved
 * conversation instead of showing the previous user's chat.
 */
function BoolMentorWidget() {
  const { user } = useAuth();
  const storageKey = messagesStorageKey(user?._id || user?.id);
  return <BoolMentorWidgetInner key={storageKey} user={user} storageKey={storageKey} />;
}

export default React.memo(BoolMentorWidget);
