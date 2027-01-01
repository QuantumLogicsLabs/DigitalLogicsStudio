import React from "react";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { streamChatMessage } from "../../services/aiStream";
import BoolMentorWidget from "./BoolMentorWidget";
import { buildChatHistory, loadStoredMessages, saveStoredMessages } from "./chatSession";
import { parseBlocks, renderChatMessage } from "./formatChatMessage";

jest.mock("../../../auth/context/AuthContext", () => ({
  useAuth: () => ({ user: { id: "u1", name: "Sara" } }),
}));

jest.mock("../../services/aiStream", () => ({
  streamChatMessage: jest.fn(),
}));

const renderMarkdown = (text) => render(<>{renderChatMessage(text)}</>).container;

describe("renderChatMessage", () => {
  test("renders a truth table", () => {
    const container = renderMarkdown(
      "Half adder:\n\n| A | B | Sum | Carry |\n|:-:|---|---|---|\n| 0 | 0 | 0 | 0 |\n| 1 | 1 | 0 | 1 |",
    );
    const headers = [...container.querySelectorAll("th")].map((th) => th.textContent);
    expect(headers).toEqual(["A", "B", "Sum", "Carry"]);
    expect(container.querySelectorAll("tbody tr")).toHaveLength(2);
    expect(container.querySelector("th").style.textAlign).toBe("center");
  });

  test("renders fenced code with its language, even before the fence closes", () => {
    const closed = renderMarkdown("Try:\n```asm\nmov ax, 5\nadd ax, bx\n```\nDone.");
    expect(closed.querySelector("pre").textContent).toBe("mov ax, 5\nadd ax, bx");
    expect(closed.querySelector(".bool-mentor-md__code-head").textContent).toMatch(/asm/);
    expect(closed.querySelector("p:last-child").textContent).toBe("Done.");

    const streaming = renderMarkdown("```asm\nmov ax, 5");
    expect(streaming.querySelector("pre").textContent).toBe("mov ax, 5");
  });

  test("renders ordered lists with their start number and nested bullets", () => {
    const container = renderMarkdown("3. Group the ones\n   - pairs\n   - quads\n4. Write the term");
    const list = container.querySelector("ol");
    expect(list.getAttribute("start")).toBe("3");
    expect(list.children).toHaveLength(2);
    expect([...list.querySelectorAll("ul li")].map((li) => li.textContent)).toEqual(["pairs", "quads"]);
  });

  test("renders inline markup but leaves Boolean products alone", () => {
    const container = renderMarkdown("Use **De Morgan's** law on *each* term: `A'B` and A*B*C + D * E");
    expect(container.querySelector("strong").textContent).toBe("De Morgan's");
    expect(container.querySelector("em").textContent).toBe("each");
    expect(container.querySelector("code").textContent).toBe("A'B");
    expect(container.textContent).toContain("A*B*C + D * E");
  });

  test("never renders model output as HTML", () => {
    const container = renderMarkdown('<img src=x onerror="alert(1)"> **<b>hi</b>**');
    expect(container.querySelector("img")).toBeNull();
    expect(container.querySelector("b")).toBeNull();
    expect(container.textContent).toContain("<img src=x");
  });

  test("keeps single line breaks and maps headings", () => {
    const blocks = parseBlocks("### Steps\nline one\nline two");
    expect(blocks.map((b) => b.type)).toEqual(["heading", "paragraph"]);
    const container = renderMarkdown("### Steps\nline one\nline two");
    expect(container.querySelector("h6").textContent).toBe("Steps");
    expect(container.querySelectorAll("p br")).toHaveLength(1);
  });
});

describe("chatSession", () => {
  test("history includes only completed question/answer pairs", () => {
    const messages = [
      { id: "1", role: "user", text: "Q1" },
      { id: "2", role: "bot", text: "A1" },
      { id: "3", role: "user", text: "Q2" },
      { id: "4", role: "error", text: "Network down", originalText: "Q2" },
      { id: "5", role: "user", text: "Q3" },
      { id: "6", role: "bot", text: "half an answ", failed: true },
      { id: "7", role: "user", text: "Q4" },
      { id: "8", role: "bot", text: "A4 (stopped)", stopped: true },
      { id: "9", role: "user", text: "Q5" },
      { id: "10", role: "bot", text: "streaming…", streaming: true },
    ];
    expect(buildChatHistory(messages)).toEqual([
      { role: "user", content: "Q1" },
      { role: "assistant", content: "A1" },
      { role: "user", content: "Q4" },
      { role: "assistant", content: "A4 (stopped)" },
    ]);
    expect(buildChatHistory(messages, 2)).toEqual([
      { role: "user", content: "Q4" },
      { role: "assistant", content: "A4 (stopped)" },
    ]);
  });

  test("persists finished user/bot messages only", () => {
    window.sessionStorage.clear();
    saveStoredMessages("k", [
      { id: "1", role: "user", text: "Q", timestamp: 1 },
      { id: "2", role: "bot", text: "A", timestamp: 2, truncated: true },
      { id: "3", role: "error", text: "oops" },
      { id: "4", role: "typing" },
    ]);
    expect(loadStoredMessages("k")).toEqual([
      { id: "1", role: "user", text: "Q", timestamp: 1 },
      { id: "2", role: "bot", text: "A", timestamp: 2, truncated: true },
    ]);
    saveStoredMessages("k", []);
    expect(window.sessionStorage.getItem("k")).toBeNull();
    window.sessionStorage.setItem("k", "{not json");
    expect(loadStoredMessages("k")).toEqual([]);
  });
});

describe("BoolMentorWidget", () => {
  beforeEach(() => {
    window.sessionStorage.clear();
    window.localStorage.clear();
    streamChatMessage.mockReset();
  });

  function openAndAsk(question) {
    fireEvent.click(screen.getByRole("button", { name: /open boolmentor chat/i }));
    const input = screen.getByLabelText("Chat message");
    fireEvent.change(input, { target: { value: question } });
    fireEvent.keyDown(input, { key: "Enter" });
    return input;
  }

  test("streams a formatted answer and remembers it for the follow-up", async () => {
    const firstReply = "A half adder adds **two bits**.\n\n| A | B | S |\n|---|---|---|\n| 0 | 1 | 1 |";
    streamChatMessage
      .mockImplementationOnce(async ({ onToken }) => {
        onToken("A half", "A half");
        return { reply: firstReply, truncated: false };
      })
      .mockImplementationOnce(async () => ({ reply: "A full adder adds three bits", truncated: true }));

    render(<BoolMentorWidget />);
    expect(screen.queryByText(/Explain Boolean Algebra/)).toBeNull(); // panel closed

    const input = openAndAsk("What is a half adder?");
    await screen.findByRole("table");
    expect(screen.getByText("two bits").tagName).toBe("STRONG");

    fireEvent.change(input, { target: { value: "and a full adder?" } });
    fireEvent.keyDown(input, { key: "Enter" });
    await screen.findByText(/cut off/);

    const followUp = streamChatMessage.mock.calls[1][0];
    expect(followUp.message).toBe("and a full adder?");
    expect(followUp.history).toEqual([
      { role: "user", content: "What is a half adder?" },
      { role: "assistant", content: firstReply },
    ]);
    expect(followUp.context).toMatchObject({ currentCourse: "DLS", currentTopic: "boolean-algebra" });
    expect(screen.getByRole("button", { name: "Continue" })).toBeInTheDocument();
    // The chat is saved in an effect that can run just after the text appears.
    await waitFor(() =>
      expect(JSON.parse(window.sessionStorage.getItem("bool-mentor-messages:u1"))).toHaveLength(4),
    );
  });

  test("offers topic-aware quick prompts", () => {
    render(<BoolMentorWidget />);
    fireEvent.click(screen.getByRole("button", { name: /open boolmentor chat/i }));
    expect(screen.getByRole("button", { name: /Give me a practice question on Boolean Algebra/ })).toBeInTheDocument();
  });

  test("Stop keeps the partial answer and re-enables sending", async () => {
    streamChatMessage.mockImplementationOnce(
      ({ onToken, signal }) =>
        new Promise((_, reject) => {
          onToken("Partial answer", "Partial answer");
          signal.addEventListener("abort", () => {
            const error = new Error("aborted");
            error.name = "AbortError";
            reject(error);
          });
        }),
    );

    render(<BoolMentorWidget />);
    openAndAsk("Explain K-maps");
    fireEvent.click(await screen.findByRole("button", { name: "Stop generating" }));

    await screen.findByText(/Stopped\./);
    expect(screen.getByText("Partial answer")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Send message" })).toBeInTheDocument();
  });

  test("shows the error with a retry, keeping text that already arrived", async () => {
    streamChatMessage.mockImplementationOnce(async ({ onToken }) => {
      onToken("Half", "Half");
      throw new Error("The AI assistant is temporarily unavailable.");
    });

    render(<BoolMentorWidget />);
    openAndAsk("What is a mux?");

    const log = screen.getByRole("log");
    await within(log).findByText("The AI assistant is temporarily unavailable.");
    expect(within(log).getByText("Half")).toBeInTheDocument();
    expect(within(log).getByRole("button", { name: /Retry/ })).toBeInTheDocument();
  });
});
