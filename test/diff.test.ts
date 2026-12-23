import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { parseDiff, type FileDiff } from "../src/diff.ts";
import { formatDiff } from "../src/format.ts";

const diff = (...lines: string[]) => lines.join("\n") + "\n";
const header = (path: string) => [`diff --git a/${path} b/${path}`, `--- a/${path}`, `+++ b/${path}`];
const numbers = (file: FileDiff | undefined) =>
  file?.hunks.flatMap((h) => h.lines.map((l) => [l.kind, l.oldLine, l.newLine]));

const example = readFileSync(new URL("../examples/off-by-one.diff", import.meta.url), "utf8");

describe("line numbers", () => {
  it("numbers added, deleted and unchanged lines", () => {
    expect(numbers(parseDiff(example)[0])).toEqual([
      ["context", 10, 10],
      ["context", 11, 11],
      ["deleted", 12, null],
      ["added", null, 12],
      ["added", null, 13],
      ["context", 13, 14],
      ["context", 14, 15],
    ]);
  });

  it("restarts from the header in every hunk", () => {
    const [file] = parseDiff(diff(...header("a.js"), "@@ -1 +1,2 @@", " a", "+b", "@@ -50 +51 @@ fn()", "-c", "+d"));
    expect(numbers(file)).toEqual([
      ["context", 1, 1],
      ["added", null, 2],
      ["deleted", 50, null],
      ["added", null, 51],
    ]);
  });

  it("does not mistake code for file headers", () => {
    const [file, ...rest] = parseDiff(diff(...header("q.sql"), "@@ -1,2 +1,2 @@", "--- old note", "+++ x", " SELECT 1;"));
    expect(rest).toEqual([]);
    expect(file?.path).toBe("q.sql");
    expect(file?.hunks[0]?.lines.map((l) => l.text)).toEqual(["-- old note", "++ x", "SELECT 1;"]);
  });

  it("skips the no-newline note", () => {
    const note = "\\ No newline at end of file";
    const [file] = parseDiff(diff(...header("a.js"), "@@ -1 +1 @@", "-a", note, "+b", note));
    expect(numbers(file)).toEqual([["deleted", 1, null], ["added", null, 1]]);
  });

  it("accepts blank context lines whose space was stripped", () => {
    const [file] = parseDiff(diff(...header("a.js"), "@@ -1,2 +1,3 @@", " a", "", "+b"));
    expect(numbers(file)).toEqual([["context", 1, 1], ["context", 2, 2], ["added", null, 3]]);
  });

  it("matches the real files when git produces the diff", () => {
    const dir = mkdtempSync(join(tmpdir(), "diff-test-"));
    try {
      const before = Array.from({ length: 60 }, (_, n) => `line ${n + 1}`);
      const after = [...before];
      after.splice(44, 3, "changed");
      after.splice(20, 2);
      after.splice(4, 0, "new 1", "new 2");
      writeFileSync(join(dir, "old"), before.join("\n"));
      writeFileSync(join(dir, "new"), after.join("\n"));

      const { stdout } = spawnSync("git", ["diff", "--no-index", "old", "new"], {
        cwd: dir,
        encoding: "utf8",
        env: { ...process.env, GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_NOSYSTEM: "1" },
      });
      const [file] = parseDiff(stdout);
      expect(file?.hunks).toHaveLength(3);
      for (const line of file!.hunks.flatMap((h) => h.lines)) {
        if (line.oldLine !== null) expect(before[line.oldLine - 1]).toBe(line.text);
        if (line.newLine !== null) expect(after[line.newLine - 1]).toBe(line.text);
      }
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe("files", () => {
  it("reads several files, including new and deleted ones", () => {
    const files = parseDiff(
      diff(
        ...header("a.js"), "@@ -1 +1 @@", "-a", "+b",
        "diff --git a/new.js b/new.js", "new file mode 100644", "--- /dev/null", "+++ b/new.js", "@@ -0,0 +1,2 @@", "+x", "+y",
        "diff --git a/old.js b/old.js", "deleted file mode 100644", "--- a/old.js", "+++ /dev/null", "@@ -1 +0,0 @@", "-z",
      ),
    );
    expect(files.map((f) => [f.path, f.status])).toEqual([
      ["a.js", "modified"],
      ["new.js", "added"],
      ["old.js", "deleted"],
    ]);
    expect(numbers(files[1])).toEqual([["added", null, 1], ["added", null, 2]]);
    expect(numbers(files[2])).toEqual([["deleted", 1, null]]);
  });

  it("reads renames and binary files, which have no hunks", () => {
    const files = parseDiff(
      diff(
        "diff --git a/old name.js b/lib/new.js", "similarity index 100%", "rename from old name.js", "rename to lib/new.js",
        "diff --git a/my logo.png b/my logo.png", "Binary files a/my logo.png and b/my logo.png differ",
      ),
    );
    expect(files).toEqual([
      { path: "lib/new.js", oldPath: "old name.js", status: "renamed", hunks: [] },
      { path: "my logo.png", oldPath: "my logo.png", status: "modified", hunks: [] },
    ]);
  });

  it("decodes paths with spaces and quoted non-ASCII paths", () => {
    const files = parseDiff(
      diff(
        "diff --git a/my file.js b/my file.js", "--- a/my file.js\t", "+++ b/my file.js\t", "@@ -1 +1 @@", "-a", "+b",
        'diff --git "a/caf\\303\\251.js" "b/caf\\303\\251.js"', '--- "a/caf\\303\\251.js"', '+++ "b/caf\\303\\251.js"', "@@ -1 +1 @@", "-a", "+b",
      ),
    );
    expect(files.map((f) => f.path)).toEqual(["my file.js", "café.js"]);
  });
});

describe("bad input", () => {
  it("returns nothing for an empty diff", () => {
    expect(parseDiff("")).toEqual([]);
  });

  it.each([
    ["text that is not a diff", "hello\n", /no "diff --git" header/],
    ["a truncated hunk", diff(...header("a.js"), "@@ -1,2 +1,2 @@", " a"), /middle of a hunk/],
    ["wrong counts", diff(...header("a.js"), "@@ -1 +1,2 @@", " a", "-b"), /header counts/],
    ["a broken hunk header", diff(...header("a.js"), "@@ nope @@"), /invalid hunk header/],
    ["a merge diff", diff("diff --cc a.js"), /not supported/],
    ["paths without a/ and b/", diff("diff --git a.js a.js", "--- a.js", "+++ a.js"), /starting with "a\/"/],
  ])("rejects %s", (_name, input, message) => {
    expect(() => parseDiff(input)).toThrow(message);
  });
});

it("formats the diff with both line numbers", () => {
  expect(formatDiff(parseDiff(example))).toBe(
    [
      "FILE cart.js (modified)",
      "  OLD   NEW",
      "   10    10   function getTotal(items) {",
      "   11    11     let total = 0;",
      "   12    -- -   for (let i = 0; i < items.length; i++) {",
      "   --    12 +   console.log(items.length);",
      "   --    13 +   for (let i = 0; i <= items.length; i++) {",
      "   13    14       total += items[i].price;",
      "   14    15     }",
    ].join("\n"),
  );
});
