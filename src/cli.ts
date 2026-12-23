import { readFileSync } from "node:fs";
import { parseDiff } from "./diff.ts";
import { formatDiff } from "./format.ts";

const path = process.argv[2];
if (!path) {
  console.error("Usage: npm run number -- <file.diff>");
  process.exit(2);
}

try {
  console.log(formatDiff(parseDiff(readFileSync(path, "utf8"))));
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
}
