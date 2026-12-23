import assert from "node:assert/strict";
import { test } from "node:test";
import {
  applyPins,
  applySpecs,
  checksGreen,
  decide,
  isMajor,
  lockOnlyName,
  mirrorBranch,
  mirrorNote,
  newestDev,
  prunable,
  readNote,
  specChanges,
  staleCopies,
} from "../../../scripts/dependabot-dev/lib.mjs";

test("staleCopies finds copies whose dev branch is gone", () => {
  assert.deepEqual(
    staleCopies([
      "main",
      "dev-1.3.0",
      "deps/dev-1.3.0/npm_and_yarn/a",
      "deps/dev-1.2.0/npm_and_yarn/b",
      "dependabot/npm_and_yarn/c",
    ]),
    ["deps/dev-1.2.0/npm_and_yarn/b"],
  );
});

const pass = {
  __typename: "CheckRun",
  status: "COMPLETED",
  conclusion: "SUCCESS",
};
const fail = {
  __typename: "CheckRun",
  status: "COMPLETED",
  conclusion: "FAILURE",
};
const running = {
  __typename: "CheckRun",
  status: "IN_PROGRESS",
  conclusion: null,
};

test("newestDev sorts by version, not text", () => {
  assert.equal(newestDev(["main", "dev-1.9.0", "dev-1.10.0"]), "dev-1.10.0");
  assert.equal(newestDev(["main"]), null);
});

test("mirror branch and note round trip", () => {
  assert.equal(
    mirrorBranch("dev-1.2.0", "dependabot/npm_and_yarn/vitest-5.1.0"),
    "deps/dev-1.2.0/npm_and_yarn/vitest-5.1.0",
  );
  assert.deepEqual(readNote(`text\n${mirrorNote(12, "abc123")}`), {
    number: 12,
    sha: "abc123",
  });
  assert.equal(readNote("nothing"), null);
});

test("checksGreen needs every check done and none failed", () => {
  assert.equal(checksGreen([pass, { ...pass, conclusion: "SKIPPED" }]), true);
  assert.equal(checksGreen([pass, fail]), false);
  assert.equal(checksGreen([pass, running]), false);
  assert.equal(checksGreen([]), false);
  assert.equal(
    checksGreen([{ __typename: "StatusContext", state: "PENDING" }]),
    false,
  );
});

test("specs only move existing names up", () => {
  const pkg = `{\n  "devDependencies": {\n    "vitest": "^4.1.0",\n    "jsdom": "^32.0.0"\n  }\n}\n`;
  const news = specChanges(
    [
      '-    "vitest": "^4.1.0",',
      '+    "vitest": "^5.1.0",',
      '+    "jsdom": "^31.0.0",',
      '+    "left-pad": "^1.0.0"',
    ].join("\n"),
  );
  const out = JSON.parse(applySpecs(pkg, news));
  assert.equal(out.devDependencies.vitest, "^5.1.0");
  assert.equal(out.devDependencies.jsdom, "^32.0.0");
  assert.equal(out.devDependencies["left-pad"], undefined);
  assert.equal(applySpecs(pkg, { jsdom: "^31.0.0" }), null);
});

test("lockfile only titles name the package", () => {
  assert.equal(
    lockOnlyName("chore(deps): bump undici from 6.29.0 to 6.29.1"),
    "undici",
  );
  assert.equal(lockOnlyName("chore(deps): bump undici"), "undici");
});

test("decide", () => {
  const pr = {
    number: 3,
    headSha: "aaa",
    mergeable: "MERGEABLE",
    checks: [pass],
  };
  assert.equal(decide({ pr, dev: null }).kind, "merge-dependabot");
  assert.equal(
    decide({ pr: { ...pr, checks: [fail] }, dev: null }).kind,
    "wait",
  );
  assert.equal(decide({ pr, dev: "dev-1.0.0", mirror: null }).kind, "build");
  const body = mirrorNote(3, "aaa");
  const mirror = {
    state: "OPEN",
    body,
    mergeable: "MERGEABLE",
    checks: [pass],
  };
  assert.equal(decide({ pr, dev: "dev-1.0.0", mirror }).kind, "merge-mirror");
  assert.equal(
    decide({ pr, dev: "dev-1.0.0", mirror: { ...mirror, checks: [fail] } })
      .kind,
    "wait",
  );
  assert.equal(
    decide({
      pr,
      dev: "dev-1.0.0",
      mirror: { ...mirror, mergeable: "CONFLICTING" },
    }).kind,
    "rebuild",
  );
  assert.equal(
    decide({ pr: { ...pr, headSha: "bbb" }, dev: "dev-1.0.0", mirror }).kind,
    "rebuild",
  );
  assert.equal(
    decide({ pr, dev: "dev-1.0.0", mirror: { ...mirror, state: "MERGED" } })
      .kind,
    "close-dependabot",
  );
});

test("prunable keeps open, recent and other branches", () => {
  const now = Date.parse("2026-11-20T12:00:00Z");
  const old = "2026-11-19T12:00:00Z";
  const branches = [
    { name: "dependabot/npm_and_yarn/zod-4.1.0", date: old },
    { name: "dependabot/npm_and_yarn/open-1.0.0", date: old },
    {
      name: "dependabot/github_actions/new-2.0.0",
      date: "2026-11-20T11:30:00Z",
    },
    { name: "deps/dev-1.2.0/dependabot/npm_and_yarn/zod-4.1.0", date: old },
    { name: "dev-1.2.0", date: old },
    { name: "main", date: old },
  ];
  assert.deepEqual(
    prunable(branches, ["dependabot/npm_and_yarn/open-1.0.0"], now),
    [
      "dependabot/npm_and_yarn/zod-4.1.0",
      "deps/dev-1.2.0/dependabot/npm_and_yarn/zod-4.1.0",
    ],
  );
});

const sha = (c) => c.repeat(40);
const digest = (c) => `sha256:${c.repeat(64)}`;

test("pins move onto a dev branch that pins something else", () => {
  const dev = [
    `        uses: github/codeql-action/upload-sarif@${sha("c")} # v4.39.6`,
    `        uses: actions/checkout@${sha("d")} # v7.0.1`,
    `FROM --platform=$BUILDPLATFORM node:26-slim@${digest("c")} AS deps`,
    `FROM debian:trixie-slim@${digest("d")}`,
  ].join("\n");
  const diff = [
    "+++ b/x",
    `-        uses: github/codeql-action/upload-sarif@${sha("a")} # v4.39.5`,
    `+        uses: github/codeql-action/upload-sarif@${sha("b")} # v4.39.7`,
    `+FROM node:26-slim@${digest("e")}`,
  ].join("\n");
  const out = applyPins(dev, diff);
  assert.ok(out.includes(`upload-sarif@${sha("b")} # v4.39.7`));
  assert.ok(out.includes(`node:26-slim@${digest("e")} AS deps`));
  assert.ok(out.includes(`actions/checkout@${sha("d")}`));
  assert.ok(out.includes(`debian:trixie-slim@${digest("d")}`));
});

test("pins never move back, and other changes are refused", () => {
  const dev = `uses: a/b@${sha("c")} # v5.0.0\nFROM node:28-slim@${digest("c")}`;
  const diff = `+uses: a/b@${sha("b")} # v4.9.0\n+FROM node:26-slim@${digest("e")}`;
  assert.equal(applyPins(dev, diff), dev);
  assert.equal(applyPins(dev, "+        run: echo hi"), null);
});

test("majors are never merged by the job", () => {
  const major = (title, body = "") => isMajor({ title, body });
  assert.ok(major("chore: bump tar from 7.5.22 to 8.0.5"));
  assert.ok(major("chore: bump node from 24-slim to 26-slim in /docker"));
  assert.ok(
    major(
      "chore: bump the actions group with 2 updates",
      "Updates `actions/checkout` from 6.0.1 to 7.0.1",
    ),
  );
  assert.ok(!major("chore: bump tar from 7.5.22 to 7.6.0"));
  assert.ok(!major("chore: bump node from `e6bedef` to `a74d637` in /docker"));
  assert.ok(
    !major(
      "chore: bump a from 1.0.0 to 1.1.0",
      "<details><summary>x</summary>\n<details>\n</details>\nBumps b from 1 to 2\n</details>",
    ),
  );

  const pr = {
    title: "chore: bump tar from 7.5.22 to 8.0.5",
    mergeable: "MERGEABLE",
    checks: [{ status: "COMPLETED", conclusion: "SUCCESS" }],
    headSha: "aaa",
  };
  assert.equal(decide({ pr, dev: null }).kind, "wait");
  assert.equal(decide({ pr, dev: "dev-1.0.0", mirror: null }).kind, "build");
  const mirror = {
    state: "OPEN",
    mergeable: "MERGEABLE",
    body: mirrorNote(1, "aaa"),
    checks: pr.checks,
  };
  assert.equal(decide({ pr, dev: "dev-1.0.0", mirror }).kind, "wait");
});
