import { test } from "node:test";
import assert from "node:assert/strict";

import {
  ignoredIds,
  missingStatements,
} from "../../.github/actions/supply-chain/vex-check.mjs";

const toml = `
[[IgnoredVulns]]
id = "GHSA-aaaa-bbbb-cccc"
reason = "x"

# a note
[[IgnoredVulns]]
ignoreUntil = 2027-01-01
id = "GHSA-dddd-eeee-ffff"
`;

const statement = (name, extra) => ({
  vulnerability: { name },
  status: "not_affected",
  ...extra,
});

test("reads every ignored id", () => {
  assert.deepEqual(ignoredIds(toml), [
    "GHSA-aaaa-bbbb-cccc",
    "GHSA-dddd-eeee-ffff",
  ]);
});

test("an ignored id needs a statement with a justification", () => {
  const vex = {
    statements: [
      statement("GHSA-aaaa-bbbb-cccc", {
        justification: "vulnerable_code_not_in_execute_path",
      }),
      statement("GHSA-dddd-eeee-ffff"),
    ],
  };
  assert.deepEqual(missingStatements(toml, vex), ["GHSA-dddd-eeee-ffff"]);
});

test("no statements at all flags everything", () => {
  assert.equal(missingStatements(toml, {}).length, 2);
});
