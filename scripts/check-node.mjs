import { readFileSync } from "node:fs";

const pinned = readFileSync(new URL("../.nvmrc", import.meta.url), "utf8").trim();
if (process.versions.node !== pinned) {
  throw new Error(`Verification requires Node ${pinned}; found ${process.versions.node}`);
}
