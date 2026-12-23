import type { FileDiff } from "./diff.ts";
import { FindingSchema, type Finding } from "./finding.ts";
import { locate } from "./locate.ts";
import { buildPrompt, type Prompt } from "./prompt.ts";

export interface Usage {
  inputTokens: number;
  outputTokens: number;
}

export interface ModelReply {
  text: string;
  stopReason: string | null;
  usage: Usage;
}

export type CallModel = (prompt: Prompt) => Promise<ModelReply>;

export interface Review {
  findings: Finding[];
  moved: number;
  dropped: { reason: string; raw: unknown }[];
  /** One entry per model call, because a retry is billed too. */
  calls: Usage[];
}

/** The review did not happen. Callers must never show this as "no bugs found". */
export class ReviewFailedError extends Error {
  readonly calls: Usage[];
  constructor(message: string, calls: Usage[]) {
    super(message);
    this.name = "ReviewFailedError";
    this.calls = calls;
  }
}

const MAX_ATTEMPTS = 2;
// The same request would most likely stop the same way, so a retry only costs money.
const NO_RETRY = new Set([
  "refusal",
  "max_tokens",
  "model_context_window_exceeded",
  "guardrail_intervened",
  "content_filtered",
]);

export async function reviewDiff(files: FileDiff[], callModel: CallModel): Promise<Review> {
  if (files.every((file) => file.hunks.length === 0)) {
    return { findings: [], moved: 0, dropped: [], calls: [] };
  }

  const prompt = buildPrompt(files);
  const calls: Usage[] = [];

  while (calls.length < MAX_ATTEMPTS) {
    const reply = await callModel(prompt);
    calls.push(reply.usage);

    if (reply.stopReason !== null && NO_RETRY.has(reply.stopReason)) {
      throw new ReviewFailedError(`Review failed: the model stopped early (${reply.stopReason})`, calls);
    }
    const items = reply.stopReason === "end_turn" ? readFindings(reply.text) : null;
    if (items) return { ...checkFindings(items, files), calls };
  }
  throw new ReviewFailedError(`Review failed: unreadable model output after ${MAX_ATTEMPTS} attempts`, calls);
}

/** Returns null when the reply as a whole is unreadable. Individual findings are checked later. */
function readFindings(text: string): unknown[] | null {
  try {
    const value: unknown = JSON.parse(text);
    if (typeof value !== "object" || value === null || !("findings" in value)) return null;
    return Array.isArray(value.findings) ? value.findings : null;
  } catch {
    return null;
  }
}

function checkFindings(items: unknown[], files: FileDiff[]): Omit<Review, "calls"> {
  const findings: Finding[] = [];
  const dropped: Review["dropped"] = [];
  let moved = 0;

  for (const raw of items) {
    const parsed = FindingSchema.safeParse(raw);
    if (!parsed.success) {
      const problems = parsed.error.issues.map((issue) => `${issue.path.join(".")}: ${issue.message}`);
      dropped.push({ reason: `invalid finding (${problems.join("; ")})`, raw });
      continue;
    }
    const location = locate(parsed.data, files);
    if (location.status === "dropped") {
      dropped.push({ reason: location.reason, raw });
      continue;
    }
    if (location.status === "moved") moved++;
    findings.push(location.finding);
  }
  return { findings, moved, dropped };
}
