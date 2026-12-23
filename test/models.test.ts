import type { ConverseCommand } from "@aws-sdk/client-bedrock-runtime";
import { describe, expect, it } from "vitest";
import { converseModel } from "../src/models/converse.ts";
import { selectModel } from "../src/models/index.ts";

describe("selectModel", () => {
  it("uses Converse by default", () => {
    expect(selectModel({})).toMatchObject({ api: "converse", model: "minimax.minimax-m2.5" });
  });

  it("switches to the Claude API with one setting", () => {
    expect(selectModel({ REVIEW_API: "claude" })).toMatchObject({
      api: "claude",
      model: "global.anthropic.claude-haiku-5-5",
    });
  });

  it("lets REVIEW_MODEL override the default", () => {
    expect(selectModel({ REVIEW_MODEL: "zai.glm-5" }).model).toBe("zai.glm-5");
  });

  it("rejects an unknown API, and a non-Claude model on the Claude API", () => {
    expect(() => selectModel({ REVIEW_API: "openai" })).toThrow("REVIEW_API");
    expect(() => selectModel({ REVIEW_API: "claude", REVIEW_MODEL: "zai.glm-5" })).toThrow("only works with Claude");
  });
});

it("sends the schema to Converse and returns only the answer text", async () => {
  let sent: ConverseCommand | undefined;
  const client = {
    send: async (command: ConverseCommand) => {
      sent = command;
      return {
        output: {
          message: {
            role: "assistant",
            content: [{ reasoningContent: { reasoningText: { text: "thinking" } } }, { text: '{"findings":[]}' }],
          },
        },
        stopReason: "end_turn",
        usage: { inputTokens: 7, outputTokens: 3, totalTokens: 10 },
      };
    },
  };
  const reply = await converseModel("m", "us-east-1", client as never)({ system: "s", user: "u" });

  expect(reply).toEqual({
    text: '{"findings":[]}',
    stopReason: "end_turn",
    usage: { inputTokens: 7, outputTokens: 3 },
  });
  const schema = JSON.parse(sent?.input.outputConfig?.textFormat?.structure?.jsonSchema?.schema ?? "{}");
  expect(schema.required).toEqual(["findings"]);
});
