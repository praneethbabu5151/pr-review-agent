import { readFileSync } from "node:fs";
import { estimateCost } from "./cost.ts";
import { parseDiff, type FileDiff } from "./diff.ts";
import { formatDiff } from "./format.ts";
import { selectModel } from "./models/index.ts";
import { reviewDiff, ReviewFailedError, type Review, type Usage } from "./review.ts";

const [command, path] = process.argv.slice(2);
if ((command !== "number" && command !== "review") || !path) {
  console.error("Usage: npm run number -- <file.diff>\n       npm run review -- <file.diff>");
  process.exit(2);
}

try {
  const files = parseDiff(readFileSync(path, "utf8"));
  if (command === "number") console.log(formatDiff(files));
  else await review(files);
} catch (error) {
  console.error(clean(error instanceof Error ? error.message : String(error)));
  process.exitCode = 1;
}

async function review(files: FileDiff[]): Promise<void> {
  const { api, model, callModel } = selectModel(process.env);
  const start = performance.now();
  const log = (status: string, calls: Usage[], extra: object = {}) =>
    console.error(
      JSON.stringify({
        status,
        api,
        model,
        latencyMs: Math.round(performance.now() - start),
        attempts: calls.length,
        inputTokens: calls.reduce((sum, call) => sum + call.inputTokens, 0),
        outputTokens: calls.reduce((sum, call) => sum + call.outputTokens, 0),
        estimatedCostUsd: estimateCost(model, calls),
        ...extra,
      }),
    );

  try {
    const result = await reviewDiff(files, callModel);
    console.log(clean(formatReview(result)));
    log("ok", result.calls, { findings: result.findings.length, moved: result.moved, dropped: result.dropped });
  } catch (error) {
    log("failed", error instanceof ReviewFailedError ? error.calls : []);
    throw error;
  }
}

function formatReview({ findings, dropped, calls }: Review): string {
  if (calls.length === 0) return "Nothing to review: the diff has no text changes.";
  if (findings.length === 0) {
    return dropped.length === 0 ? "No bugs found." : `No usable findings (${dropped.length} dropped, see log).`;
  }
  return findings
    .map((f) => {
      const line = f.side === "LEFT" ? `${f.line} (deleted)` : f.line;
      return `[${f.severity}] ${f.file}:${line}\n  ${f.code.trim()}\n  Issue: ${f.issue}\n  Fix:   ${f.suggestion}`;
    })
    .join("\n\n");
}

/** Removes control characters, so text from a PR cannot send escape codes to the terminal. */
function clean(text: string): string {
  return text.replace(/[\u0000-\u0009\u000b-\u001f\u007f-\u009f]/g, " ");
}
