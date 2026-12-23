import { AnthropicBedrock } from "@anthropic-ai/bedrock-sdk";
import type { CallModel } from "../review.ts";
import { MAX_OUTPUT_TOKENS, reviewFormat } from "./schema.ts";

/** Claude's own Messages API, served by Bedrock. Works with Claude models only. */
export function claudeModel(model: string, region: string): CallModel {
  const client = new AnthropicBedrock({ awsRegion: region });

  return async ({ system, user }) => {
    // create(), not parse(): parse() rejects the whole reply if a single finding is invalid.
    const message = await client.messages.create({
      model,
      max_tokens: MAX_OUTPUT_TOKENS,
      system,
      messages: [{ role: "user", content: user }],
      output_config: { effort: "medium", format: reviewFormat },
    });
    return {
      text: message.content.map((block) => (block.type === "text" ? block.text : "")).join(""),
      stopReason: message.stop_reason,
      usage: { inputTokens: message.usage.input_tokens, outputTokens: message.usage.output_tokens },
    };
  };
}
