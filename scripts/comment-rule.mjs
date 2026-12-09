import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { ESLint } from "eslint";

const entries = JSON.parse(readFileSync(new URL("./comment-allowlist.json", import.meta.url), "utf8"));

function validateEntry(entry, today, markers) {
  const { path, marker, rationale, owner, reviewDate } = entry;
  const key = JSON.stringify([path, marker]);
  const validDate = /^\d{4}-\d{2}-\d{2}$/.test(reviewDate) && reviewDate > today;
  if (![path, marker, rationale, owner].every(value => typeof value === "string" && value.trim()) || !validDate || markers.has(key)) {
    throw new Error(`Invalid, expired, or duplicate comment exception: ${path}`);
  }
  markers.add(key);
}

export async function verifyCommentAllowlist() {
  const eslint = new ESLint();
  const today = new Date().toISOString().slice(0, 10);
  const markers = new Set();
  for (const entry of entries) {
    validateEntry(entry, today, markers);
    const { path } = entry;
    if (await eslint.isPathIgnored(resolve(path))) throw new Error(`Ignored comment exception: ${path}`);
    const results = await eslint.lintFiles([path]);
    if (results.length !== 1 || results[0].errorCount !== 0) {
      throw new Error(`Unmatched or invalid comment exception: ${path}`);
    }
  }
}

export const commentRule = {
  meta: {
    type: "problem",
    schema: [],
    messages: { prohibited: "Source comments require a reviewed exception.", unmatched: "Comment exception must match exactly one token." },
  },
  create(context) {
    const allowed = entries.filter(entry => resolve(entry.path) === context.filename);
    return {
      Program(node) {
        const comments = context.sourceCode.getAllComments();
        for (const comment of comments) {
          if (!allowed.some(entry => entry.marker === context.sourceCode.getText(comment))) {
            context.report({ loc: comment.loc, messageId: "prohibited" });
          }
        }
        for (const entry of allowed) {
          if (comments.filter(comment => entry.marker === context.sourceCode.getText(comment)).length !== 1) {
            context.report({ node, messageId: "unmatched" });
          }
        }
      },
    };
  },
};
