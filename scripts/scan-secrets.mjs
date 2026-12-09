import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";

function run(command, args) {
  const result = spawnSync(command, args, { encoding: "utf8", maxBuffer: 20 * 1024 * 1024 });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(result.stderr || `${command} failed (${result.status})`);
  return result.stdout;
}

const sharedArgs = ["--redact", "--no-banner", "--ignore-gitleaks-allow"];
run("gitleaks", ["git", ...sharedArgs, "--log-opts=--all", "."]);
run("gitleaks", ["git", ...sharedArgs, "--staged", "."]);
const paths = run("git", ["ls-files", "-z", "--cached", "--others", "--exclude-standard"]).split("\0").filter(Boolean);
for (const path of new Set(paths)) {
  if (existsSync(path)) run("gitleaks", ["dir", ...sharedArgs, "--", path]);
}
console.log("Secret scan passed for history and the working tree.");
