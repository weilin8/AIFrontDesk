import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { verifyCommentAllowlist } from "./comment-rule.mjs";

function run(bin, args, expectedCode, expectedOutput, options = {}) {
  const result = spawnSync(resolve("node_modules/.bin", bin), args, { encoding: "utf8", ...options });
  if (result.error) throw result.error;
  const output = result.stdout + result.stderr;
  assert.equal(result.status, expectedCode, output);
  if (expectedOutput) assert.match(output, expectedOutput);
}

function checkArchitecture() {
  const cwd = mkdtempSync(join(tmpdir(), "front-desk-architecture-"));
  try {
    for (const config of [".dependency-cruiser.cjs", "tsconfig.json"]) copyFileSync(config, join(cwd, config));
    mkdirSync(join(cwd, "src/domain"), { recursive: true });
    mkdirSync(join(cwd, "src/adapters"));
    mkdirSync(join(cwd, "src/tools/policy"), { recursive: true });
    mkdirSync(join(cwd, "src/tools/calendar"), { recursive: true });
    writeFileSync(join(cwd, "src/adapters/db.ts"), "export const db = {};\n");
    writeFileSync(join(cwd, "src/tools/policy/helpers.ts"), "export const topic = 'hours';\n");
    writeFileSync(join(cwd, "src/tools/policy/index.ts"), "export { topic } from './helpers';\n");
    writeFileSync(join(cwd, "src/domain/valid.ts"), "export const model = {};\n");
    const args = ["--config", ".dependency-cruiser.cjs", "--output-type", "err", "src"];
    run("depcruise", args, 0, null, { cwd });
    writeFileSync(join(cwd, "src/domain/invalid.ts"), "import '../adapters/db';\n");
    run("depcruise", args, 1, /pure-domain/, { cwd });
    rmSync(join(cwd, "src/domain/invalid.ts"));
    writeFileSync(join(cwd, "src/tools/calendar/index.ts"), "export { topic } from '../policy/index';\n");
    run("depcruise", args, 1, /isolated-tool-implementations/, { cwd });
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
}

await verifyCommentAllowlist();
const lintArgs = ["--stdin", "--stdin-filename", "tests/gates/fixtures/failing.test.ts", "--max-warnings", "0"];
run("eslint", lintArgs, 0, null, { input: readFileSync("tests/gates/fixtures/comments.txt") });
run("eslint", lintArgs, 1, /2 problems \(2 errors, 0 warnings\)/, { input: readFileSync("tests/gates/fixtures/rejected-comments.txt") });
checkArchitecture();
run("vitest", ["run", "--config", "tests/gates/vitest.config.ts"], 1, /actual.*expected/s);
console.log("Gate fixtures passed: lint, architecture, and assertion failures block verification.");
