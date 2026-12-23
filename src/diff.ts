export type DiffLine =
  | { kind: "context"; oldLine: number; newLine: number; text: string }
  | { kind: "added"; oldLine: null; newLine: number; text: string }
  | { kind: "deleted"; oldLine: number; newLine: null; text: string };

export interface Hunk {
  header: string;
  lines: DiffLine[];
}

export type FileStatus = "added" | "deleted" | "modified" | "renamed" | "copied";

export interface FileDiff {
  /** Current path. For a deleted file, the path it had before. */
  path: string;
  oldPath: string;
  status: FileStatus;
  /** Empty for binary files, pure renames and mode changes. */
  hunks: Hunk[];
}

export class DiffParseError extends Error {
  constructor(message: string, inputLine: number) {
    super(`Diff line ${inputLine}: ${message}`);
    this.name = "DiffParseError";
  }
}

// A missing count means 1: "@@ -5 +5 @@" is the same as "@@ -5,1 +5,1 @@".
const HUNK_HEADER = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/;

/** Parses the output of `git diff`. Throws on malformed input rather than guess a line number. */
export function parseDiff(raw: string): FileDiff[] {
  const input = raw.split("\n");
  if (input.at(-1) === "") input.pop();

  const files: FileDiff[] = [];
  let file: FileDiff | undefined;
  let i = 0;

  while (i < input.length) {
    const line = input[i]!;
    const lineNumber = i + 1;
    i++;

    if (line.startsWith("diff --git ")) {
      const path = pathFromGitHeader(line);
      file = { path, oldPath: path, status: "modified", hunks: [] };
      files.push(file);
      continue;
    }
    if (line.startsWith("diff --cc ") || line.startsWith("diff --combined ")) {
      throw new DiffParseError("merge (combined) diffs are not supported", lineNumber);
    }
    if (line.startsWith("@@")) {
      if (!file) throw new DiffParseError("hunk found before any file header", lineNumber);
      const { hunk, next } = parseHunk(input, i - 1);
      file.hunks.push(hunk);
      i = next;
      continue;
    }
    if (file) applyFileHeader(file, line, lineNumber);
  }

  if (files.length === 0 && raw.trim() !== "") {
    throw new DiffParseError('no "diff --git" header found', 1);
  }
  for (const f of files) {
    if (f.path === "") throw new Error("Could not read a file path from the diff");
  }
  return files;
}

/**
 * The header counts decide where a hunk ends, not the look of each line.
 * A deleted SQL comment "-- note" appears as "--- note", just like a file header.
 */
function parseHunk(input: string[], start: number): { hunk: Hunk; next: number } {
  const header = input[start]!;
  const match = HUNK_HEADER.exec(header);
  if (!match) throw new DiffParseError(`invalid hunk header "${header}"`, start + 1);

  let oldLine = Number(match[1]);
  let oldLeft = Number(match[2] ?? 1);
  let newLine = Number(match[3]);
  let newLeft = Number(match[4] ?? 1);

  const lines: DiffLine[] = [];
  let i = start + 1;

  while (oldLeft > 0 || newLeft > 0) {
    const line = input[i];
    if (line === undefined) throw new DiffParseError("diff ends in the middle of a hunk", i);
    i++;

    const text = line.slice(1);
    // Some tools strip trailing spaces, which turns a blank context line into "".
    const marker = line === "" ? " " : line[0];

    if (marker === "+" && newLeft > 0) {
      lines.push({ kind: "added", oldLine: null, newLine: newLine++, text });
      newLeft--;
    } else if (marker === "-" && oldLeft > 0) {
      lines.push({ kind: "deleted", oldLine: oldLine++, newLine: null, text });
      oldLeft--;
    } else if (marker === " " && oldLeft > 0 && newLeft > 0) {
      lines.push({ kind: "context", oldLine: oldLine++, newLine: newLine++, text });
      oldLeft--;
      newLeft--;
    } else if (marker !== "\\") {
      // "\ No newline at end of file" is a note from git, not a line of code.
      throw new DiffParseError("hunk content does not match its header counts", i);
    }
  }
  return { hunk: { header, lines }, next: i };
}

function applyFileHeader(file: FileDiff, line: string, lineNumber: number): void {
  if (line.startsWith("new file mode ")) file.status = "added";
  else if (line.startsWith("deleted file mode ")) file.status = "deleted";
  else if (line.startsWith("rename from ") || line.startsWith("copy from ")) {
    file.status = line.startsWith("rename") ? "renamed" : "copied";
    file.oldPath = unquote(line.slice(line.indexOf(" from ") + 6));
  } else if (line.startsWith("rename to ") || line.startsWith("copy to ")) {
    file.path = unquote(line.slice(line.indexOf(" to ") + 4));
  } else if (line.startsWith("--- ")) {
    const path = parsePath(line.slice(4), "a/", lineNumber);
    if (path !== null) file.oldPath = path;
  } else if (line.startsWith("+++ ")) {
    const path = parsePath(line.slice(4), "b/", lineNumber);
    // /dev/null means the file was deleted, so keep the old path.
    file.path = path ?? file.oldPath;
    if (file.status === "added") file.oldPath = file.path;
  }
}

function parsePath(value: string, prefix: "a/" | "b/", lineNumber: number): string | null {
  // Git adds a trailing tab when the path contains a space.
  const path = unquote(value.replace(/\t$/, ""));
  if (path === "/dev/null") return null;
  if (!path.startsWith(prefix)) {
    throw new DiffParseError(`expected a path starting with "${prefix}", got "${path}"`, lineNumber);
  }
  return path.slice(prefix.length);
}

/**
 * Needed for files with no ---/+++ lines, such as binary files. Without a rename,
 * both halves of "a/X b/X" have the same length, so this works even with spaces in X.
 * Returns "" for renames, whose paths come from the "rename" lines instead.
 */
function pathFromGitHeader(line: string): string {
  const rest = line.slice("diff --git ".length);
  const middle = (rest.length - 1) / 2;
  const left = unquote(rest.slice(0, middle));
  const right = unquote(rest.slice(middle + 1));
  const same = left.startsWith("a/") && right.startsWith("b/") && left.slice(2) === right.slice(2);
  return same ? right.slice(2) : "";
}

const ESCAPES: Record<string, number> = {
  a: 7, b: 8, t: 9, n: 10, v: 11, f: 12, r: 13, '"': 34, "\\": 92,
};

/** Git quotes unusual paths and writes non-ASCII bytes in octal: "caf\303\251.js" is café.js. */
function unquote(value: string): string {
  if (value.length < 2 || !value.startsWith('"') || !value.endsWith('"')) return value;
  const parts = value.slice(1, -1).match(/\\[0-7]{3}|\\.|[^\\]+/g) ?? [];
  return Buffer.concat(
    parts.map((part) => {
      if (!part.startsWith("\\")) return Buffer.from(part);
      const code = part.slice(1);
      return Buffer.from([ESCAPES[code] ?? parseInt(code, 8)]);
    }),
  ).toString("utf8");
}
