import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import path from "node:path";
import test from "node:test";
import { root } from "../../scripts/lib.mjs";

test("validate only reads the plugin indexes, not the themes one", () => {
  const run = spawnSync(
    process.execPath,
    [path.join(root, "scripts/validate.mjs"), "--offline"],
    { cwd: root, encoding: "utf8" },
  );
  assert.equal(run.status, 0, run.stdout + run.stderr);
  assert.doesNotMatch(run.stdout + run.stderr, /themes\/index\.json/);
});
