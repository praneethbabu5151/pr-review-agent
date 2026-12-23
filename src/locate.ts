import type { DiffLine, FileDiff } from "./diff.ts";
import type { Finding } from "./finding.ts";

export type Location =
  | { status: "kept" | "moved"; finding: Finding }
  | { status: "dropped"; reason: string };

/** Checks a finding's line number against the code it quotes, and fixes it only when that is unambiguous. */
export function locate(finding: Finding, files: FileDiff[]): Location {
  const file = files.find((f) => f.path === finding.file);
  if (!file) return { status: "dropped", reason: `file "${finding.file}" is not in the diff` };

  const matches = file.hunks
    .flatMap((hunk) => hunk.lines)
    .filter((line) => line.text.trim() === finding.code.trim())
    .map(position);

  if (matches.some((m) => m.side === finding.side && m.line === finding.line)) {
    return { status: "kept", finding };
  }
  if (matches.length === 1) {
    return { status: "moved", finding: { ...finding, ...matches[0]! } };
  }
  const reason =
    matches.length === 0
      ? "the quoted code is not in this file's diff"
      : `the quoted code appears ${matches.length} times, none at the given line`;
  return { status: "dropped", reason };
}

function position(line: DiffLine): Pick<Finding, "side" | "line"> {
  return line.kind === "deleted"
    ? { side: "LEFT", line: line.oldLine }
    : { side: "RIGHT", line: line.newLine };
}
