import type { CallModel } from "../review.ts";
import { claudeModel } from "./claude.ts";
import { converseModel } from "./converse.ts";

const APIS = {
  converse: { create: converseModel, defaultModel: "minimax.minimax-m2.5" },
  claude: { create: claudeModel, defaultModel: "global.anthropic.claude-haiku-5-5" },
};

export interface SelectedModel {
  api: string;
  model: string;
  callModel: CallModel;
}

/** Reads REVIEW_API ("converse" or "claude") and REVIEW_MODEL. The rest of the app does not know which is used. */
export function selectModel(env: NodeJS.ProcessEnv): SelectedModel {
  const api = env["REVIEW_API"] || "converse";
  if (api !== "converse" && api !== "claude") {
    throw new Error(`REVIEW_API must be "converse" or "claude", got "${api}"`);
  }
  const { create, defaultModel } = APIS[api];
  const model = env["REVIEW_MODEL"] || defaultModel;
  if (api === "claude" && !model.includes("anthropic.")) {
    throw new Error(`REVIEW_API=claude only works with Claude models, got "${model}"`);
  }
  return { api, model, callModel: create(model, env["AWS_REGION"] || "us-east-1") };
}
