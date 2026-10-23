/**
 * Guard: every *.test.ts / *.test.mjs file in the project must be matched by
 * one of the globs in package.json's "test" script, so a test file outside
 * the glob can never be silently skipped.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const SKIPPED_DIRS = new Set(["node_modules", ".next", ".git", "test-results"]);

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) {
      if (!SKIPPED_DIRS.has(name)) {
        walk(full, out);
      }
    } else if (/\.test\.(ts|mjs)$/.test(name)) {
      out.push(path.relative(root, full).split(path.sep).join("/"));
    }
  }
  return out;
}

function testGlobs() {
  const script = JSON.parse(readFileSync(path.join(root, "package.json"), "utf8")).scripts.test;
  return script.split(/\s+/).filter((token) => /\.test\.(ts|mjs)$/.test(token));
}

function globToRegExp(glob) {
  const escaped = glob.replace(/[.+^${}()|[\]\\]/g, "\\$&").replace(/\*/g, "[^/]*");
  return new RegExp(`^${escaped}$`);
}

test("the test script lists at least one glob", () => {
  assert.ok(testGlobs().length > 5);
});

test("every test file on disk is matched by a glob in the npm test script", () => {
  const patterns = testGlobs().map(globToRegExp);
  const files = walk(root);
  assert.ok(files.length > 20);
  const unmatched = files.filter((file) => !patterns.some((pattern) => pattern.test(file)));
  assert.deepEqual(unmatched, []);
});

test("every glob in the npm test script matches at least one file (no dead globs)", () => {
  const files = walk(root);
  for (const glob of testGlobs()) {
    const pattern = globToRegExp(glob);
    assert.ok(files.some((file) => pattern.test(file)), glob);
  }
});
