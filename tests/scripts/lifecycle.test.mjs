import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import {
  adoptedInto,
  adoptingSubmissions,
  adoptionDigest,
  adoptionProblem,
  applyLifecycle,
  claimFor,
  listedAdoption,
  statusOf,
} from "../../scripts/lifecycle.mjs";
import {
  needsSigning,
  plannedAdoptions,
  signAdoptions,
} from "../../scripts/trust/adopt.mjs";
import { chainSign } from "../../scripts/trust/lib.mjs";
import {
  makeCert,
  makeOnlineKey,
  makeRevocations,
  makeRoot,
  trustFolder,
} from "./trust/fixture.mjs";

const lifecycle = {
  builtIn: { "27.1.0": ["ssh-terminal", "wall-display"] },
  notices: { cron: "Has a known security problem, turn it off." },
};
const official = {
  id: "cron",
  repository: "https://github.com/Termix-SSH/Plugin-Cron",
};
const submission = {
  id: "cron",
  adopts: "cron",
  repository: "https://github.com/someone/Plugin-Cron",
  maintainers: ["someone", "helper"],
  versions: [{ version: "1.5.0", sha256: "a".repeat(64) }],
};

test("an official plugin is built in or no longer maintained", () => {
  assert.equal(statusOf(lifecycle, "ssh-terminal"), "built-in");
  assert.equal(statusOf(lifecycle, "wall-display"), "built-in");
  assert.equal(statusOf(lifecycle, "cron"), "unmaintained");
});

test("a takeover of an unmaintained plugin passes", () => {
  assert.equal(
    adoptionProblem({
      head: submission,
      base: null,
      official,
      lifecycle,
      adoptions: {},
    }),
    null,
  );
});

test("an official id without adopts is refused", () => {
  const { adopts: _adopts, ...head } = submission;
  assert.match(
    adoptionProblem({ head, base: null, official, lifecycle, adoptions: {} }),
    /official plugin id/,
  );
});

test("a claim on another id is refused", () => {
  assert.match(
    adoptionProblem({
      head: { ...submission, adopts: "docker" },
      base: null,
      official,
      lifecycle,
      adoptions: {},
    }),
    /own id/,
  );
});

test("adopts on an id that is not official is refused", () => {
  assert.match(
    adoptionProblem({
      head: { ...submission, id: "mine", adopts: "mine" },
      base: null,
      official: undefined,
      lifecycle,
      adoptions: {},
    }),
    /not an official plugin/,
  );
});

test("a plugin Termix has built in can't be taken over", () => {
  assert.match(
    adoptionProblem({
      head: { ...submission, id: "ssh-terminal", adopts: "ssh-terminal" },
      base: null,
      official: { id: "ssh-terminal" },
      lifecycle,
      adoptions: {},
    }),
    /built into Termix/,
  );
});

test("a second takeover is refused, the adopter's own updates pass", () => {
  const adoptions = { cron: { ...claimFor(submission), signatures: [] } };
  assert.match(
    adoptionProblem({
      head: submission,
      base: null,
      official,
      lifecycle,
      adoptions,
    }),
    /already taken over by someone/,
  );
  assert.equal(
    adoptionProblem({
      head: submission,
      base: submission,
      official,
      lifecycle,
      adoptions,
    }),
    null,
  );
});

test("a plain community plugin is not affected", () => {
  const head = { ...submission, id: "mine" };
  delete head.adopts;
  assert.equal(
    adoptionProblem({
      head,
      base: null,
      official: undefined,
      lifecycle,
      adoptions: {},
    }),
    null,
  );
});

function setup({ revoked = [] } = {}) {
  const root = makeRoot();
  const online = makeOnlineKey();
  const cert = makeCert(root, online);
  const trust = trustFolder({
    official: [root],
    community: [root],
    certs: { official: [cert] },
    revocations: {
      community: makeRevocations(root, {
        tier: "community",
        plugins: revoked.map((id) => ({ id })),
      }),
    },
  });
  const base = fs.mkdtempSync(path.join(os.tmpdir(), "termix-lifecycle-"));
  const officialDir = path.join(base, "official");
  const communityDir = path.join(base, "community");
  fs.mkdirSync(officialDir);
  fs.mkdirSync(path.join(communityDir, "plugins"), { recursive: true });
  fs.writeFileSync(
    path.join(officialDir, "index.json"),
    JSON.stringify({ plugins: [{ id: "cron" }, { id: "ssh-terminal" }] }),
  );
  fs.writeFileSync(
    path.join(officialDir, "lifecycle.json"),
    JSON.stringify(lifecycle),
  );
  fs.writeFileSync(
    path.join(communityDir, "plugins", "cron.json"),
    JSON.stringify(submission),
  );
  const sign = (digest, key, options) =>
    chainSign(digest, key, { ...options, dir: trust.dir("official") });
  return {
    online,
    cert,
    trust,
    officialDir,
    communityDir,
    sign,
    revocations: JSON.parse(
      fs.readFileSync(
        path.join(trust.dir("community"), "revocations.json"),
        "utf8",
      ),
    ),
    cleanup() {
      trust.cleanup();
      fs.rmSync(base, { recursive: true, force: true });
    },
  };
}

test("adopt signs a merged takeover and sync lists it on the official entry", () => {
  const env = setup();
  try {
    const { store, next } = plannedAdoptions({
      official: env.officialDir,
      community: env.communityDir,
      revocations: env.revocations,
    });
    assert.equal(needsSigning(store, next, [env.cert]), true);
    assert.equal(
      signAdoptions(next, env.online.privateKey, [env.cert], env.sign),
      1,
    );
    assert.equal(needsSigning(next, next, [env.cert]), false);
    // Signing again adds nothing.
    assert.equal(
      signAdoptions(next, env.online.privateKey, [env.cert], env.sign),
      0,
    );

    const submissions = adoptingSubmissions(env.communityDir);
    const entry = applyLifecycle(
      { ...official, versions: [] },
      { lifecycle, adoptions: next, submissions, certs: [env.cert] },
    );
    assert.equal(entry.status, "unmaintained");
    assert.equal(entry.notice, lifecycle.notices.cron);
    assert.deepEqual(
      { ...entry.adoptedBy, signatures: undefined },
      {
        registry: "community",
        repo: submission.repository,
        developer: "someone",
        signatures: undefined,
      },
    );
    assert.equal(adoptedInto(entry, "community", submission.repository), true);
    assert.equal(
      adoptedInto(entry, "community", "https://github.com/x/y"),
      false,
    );
    assert.equal(
      adoptedInto(entry, "my-registry", submission.repository),
      false,
    );
  } finally {
    env.cleanup();
  }
});

test("an unsigned or changed claim is not listed", () => {
  const env = setup();
  try {
    const { next } = plannedAdoptions({
      official: env.officialDir,
      community: env.communityDir,
      revocations: env.revocations,
    });
    const submissions = adoptingSubmissions(env.communityDir);
    assert.equal(listedAdoption("cron", next, submissions, [env.cert]), null);

    signAdoptions(next, env.online.privateKey, [env.cert], env.sign);
    const moved = {
      cron: { ...next.cron, repo: "https://github.com/attacker/Plugin-Cron" },
    };
    assert.equal(listedAdoption("cron", moved, submissions, [env.cert]), null);

    const other = makeOnlineKey();
    const forged = {
      cron: {
        ...next.cron,
        signatures: [
          {
            keyId: env.online.keyId,
            sig: crypto
              .sign(null, adoptionDigest(next.cron), other.privateKey)
              .toString("base64"),
          },
        ],
      },
    };
    assert.equal(listedAdoption("cron", forged, submissions, [env.cert]), null);
  } finally {
    env.cleanup();
  }
});

test("a built-in id never shows a hand off", () => {
  const entry = applyLifecycle(
    { id: "ssh-terminal", versions: [], adoptedBy: { registry: "community" } },
    { lifecycle, adoptions: {}, submissions: new Map(), certs: [] },
  );
  assert.equal(entry.status, "built-in");
  assert.equal(entry.builtInSince, "27.1.0");
  assert.equal(entry.adoptedBy, undefined);
});

test("a revoked community plugin gets no hand off, and an old one is dropped", () => {
  const env = setup({ revoked: ["cron"] });
  try {
    fs.writeFileSync(
      path.join(env.officialDir, "adoptions.json"),
      JSON.stringify({ cron: { ...claimFor(submission), signatures: [] } }),
    );
    const { store, next } = plannedAdoptions({
      official: env.officialDir,
      community: env.communityDir,
      revocations: env.revocations,
    });
    assert.deepEqual(next, {});
    assert.equal(needsSigning(store, next, [env.cert]), true);
  } finally {
    env.cleanup();
  }
});
