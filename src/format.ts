import type { DiffLine, FileDiff } from "./diff.ts";

const MARKERS: Record<DiffLine["kind"], string> = { added: "+", deleted: "-", context: " " };

/** Renders a parsed diff with explicit old and new line numbers, so the model never counts. */
export function formatDiff(files: FileDiff[]): string {
  return files.map(formatFile).join("\n\n");
}

function formatFile(file: FileDiff): string {
  const from = file.oldPath === file.path ? "" : `, was ${safePath(file.oldPath)}`;
  const title = `FILE ${safePath(file.path)} (${file.status}${from})`;
  if (file.hunks.length === 0) return `${title}\n(no text changes)`;

  const hunks = file.hunks.map((hunk) => hunk.lines.map(formatLine).join("\n"));
  return `${title}\n  OLD   NEW\n${hunks.join("\n  ...\n")}`;
}

function formatLine(line: DiffLine): string {
  const old = String(line.oldLine ?? "--").padStart(5);
  const current = String(line.newLine ?? "--").padStart(5);
  return `${old} ${current} ${MARKERS[line.kind]} ${line.text}`;
}

/** Git allows newlines in file names. Escape them so a name cannot fake extra lines in the prompt. */
function safePath(path: string): string {
  return /[\u0000-\u001f]/.test(path) ? JSON.stringify(path) : path;
}
