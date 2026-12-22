/**
 * /community/<postId> must refresh the SAME Community token options as the
 * page guard uses (docs/implementation/slice2b-design-note.md Decision 1).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { gatedRefreshFor, tokenOptionsFor } from "./gatedRefresh.ts";
import { resolveGateConfig } from "./verificationConfig.ts";

test("/community/p1 maps to the same options as the page guard; look-alikes do not", () => {
  const resolved = resolveGateConfig("16plus", {});
  assert.ok(resolved.ok);
  assert.deepEqual(gatedRefreshFor("/community/p1"), tokenOptionsFor(resolved.config));
  assert.deepEqual(gatedRefreshFor("/community/p1"), gatedRefreshFor("/community"));
  assert.equal(gatedRefreshFor("/communityfoo/p1"), null);
});
