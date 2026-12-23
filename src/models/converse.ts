import { BedrockRuntimeClient, ConverseCommand } from "@aws-sdk/client-bedrock-runtime";
import type { CallModel } from "../review.ts";
import { MAX_OUTPUT_TOKENS, reviewFormat } from "./schema.ts";

/** Bedrock's Converse API: one request format for every vendor. The model must support structured outputs. */
export function converseModel(
  model: string,
  region: string,
  client: Pick<BedrockRuntimeClient, "send"> = new BedrockRuntimeClient({ region }),
): CallModel {
  return async ({ system, user }) => {
    const response = await client.send(
      new ConverseCommand({
        modelId: model,
        system: [{ text: system }],
        messages: [{ role: "user", content: [{ text: user }] }],
        inferenceConfig: { maxTokens: MAX_OUTPUT_TOKENS },
        outputConfig: {
          textFormat: {
            type: "json_schema",
            structure: { jsonSchema: { name: "review", schema: JSON.stringify(reviewFormat.schema) } },
          },
        },
      }),
    );
    return {
      // Reasoning models also return reasoning blocks, which have no text field.
      text: (response.output?.message?.content ?? []).map((block) => block.text ?? "").join(""),
      stopReason: response.stopReason ?? null,
      usage: {
        inputTokens: response.usage?.inputTokens ?? 0,
        outputTokens: response.usage?.outputTokens ?? 0,
      },
    };
  };
}
