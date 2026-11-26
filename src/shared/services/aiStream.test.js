import { createSseParser, streamChatMessage } from "./aiStream";

function textResponse(body, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    body: null,
    text: async () => body,
    json: async () => JSON.parse(body),
  };
}

function jsonResponse(data, status = 200) {
  return textResponse(JSON.stringify(data), status);
}

const sse = (...events) => events.map((e) => `data: ${JSON.stringify(e)}\n\n`).join("");

afterEach(() => {
  delete global.fetch;
});

describe("createSseParser", () => {
  test("reassembles events split across chunks and skips malformed data", () => {
    const events = [];
    const parser = createSseParser((e) => events.push(e));
    parser.push('data: {"tok');
    parser.push('en":"a"}\r\n');
    parser.push('\r\ndata: {"token":"b"}\n\ndata: not-json\n\n: comment\n\n');
    parser.push('data: {"done":true}');
    expect(events).toEqual([{ token: "a" }, { token: "b" }]);
    parser.flush();
    expect(events).toEqual([{ token: "a" }, { token: "b" }, { done: true }]);
  });
});

describe("streamChatMessage", () => {
  test("streams tokens and posts message, context and history", async () => {
    global.fetch = jest.fn().mockResolvedValue(
      textResponse(sse({ token: "Hel" }, { token: "lo" }, { done: true, truncated: false })),
    );
    const seen = [];
    const history = [{ role: "user", content: "Q" }, { role: "assistant", content: "A" }];

    const result = await streamChatMessage({
      message: "Hi",
      context: { currentCourse: "DLS" },
      history,
      onToken: (token, full) => seen.push([token, full]),
    });

    expect(result).toEqual({ reply: "Hello", truncated: false });
    expect(seen).toEqual([["Hel", "Hel"], ["lo", "Hello"]]);
    const [url, init] = global.fetch.mock.calls[0];
    expect(url).toMatch(/\/ai\/chat\/stream$/);
    expect(init.credentials).toBe("include");
    expect(JSON.parse(init.body)).toEqual({ message: "Hi", context: { currentCourse: "DLS" }, history });
  });

  test("reports a truncated reply when the model hit its limit or the stream ended early", async () => {
    global.fetch = jest.fn().mockResolvedValue(textResponse(sse({ token: "x" }, { done: true, truncated: true })));
    await expect(streamChatMessage({ message: "Hi" })).resolves.toEqual({ reply: "x", truncated: true });

    global.fetch = jest.fn().mockResolvedValue(textResponse(sse({ token: "partial" })));
    await expect(streamChatMessage({ message: "Hi" })).resolves.toEqual({ reply: "partial", truncated: true });
  });

  test("surfaces a mid-stream error event", async () => {
    global.fetch = jest.fn().mockResolvedValue(
      textResponse(sse({ token: "x" }, { error: "The AI assistant is temporarily unavailable." })),
    );
    await expect(streamChatMessage({ message: "Hi" })).rejects.toThrow("temporarily unavailable");
  });

  test("uses the server's error message, or a login hint for 401", async () => {
    global.fetch = jest.fn().mockResolvedValue(jsonResponse({ error: "Too long." }, 400));
    await expect(streamChatMessage({ message: "Hi" })).rejects.toThrow("Too long.");

    global.fetch = jest.fn().mockResolvedValue(textResponse("Unauthorized", 401));
    await expect(streamChatMessage({ message: "Hi" })).rejects.toThrow("Please log in to use BoolMentor.");
  });

  test("falls back to the non-streaming endpoint when /chat/stream is missing", async () => {
    global.fetch = jest
      .fn()
      .mockResolvedValueOnce(textResponse("Not found", 404))
      .mockResolvedValueOnce(jsonResponse({ reply: " Hi there ", truncated: false }));
    const onToken = jest.fn();

    await expect(streamChatMessage({ message: "Hi", onToken })).resolves.toEqual({
      reply: "Hi there",
      truncated: false,
    });
    expect(global.fetch.mock.calls[1][0]).toMatch(/\/ai\/chat$/);
    expect(onToken).toHaveBeenCalledWith("Hi there", "Hi there");
  });

  test("maps network failures to a friendly message but lets aborts through", async () => {
    global.fetch = jest.fn().mockRejectedValue(new TypeError("Failed to fetch"));
    await expect(streamChatMessage({ message: "Hi" })).rejects.toThrow("Could not reach BoolMentor");

    const abortError = new Error("The user aborted a request.");
    abortError.name = "AbortError";
    global.fetch = jest.fn().mockRejectedValue(abortError);
    await expect(streamChatMessage({ message: "Hi" })).rejects.toMatchObject({ name: "AbortError" });
  });

  test("rejects an empty reply", async () => {
    global.fetch = jest.fn().mockResolvedValue(textResponse(sse({ done: true })));
    await expect(streamChatMessage({ message: "Hi" })).rejects.toThrow("didn't send a reply");
  });
});
