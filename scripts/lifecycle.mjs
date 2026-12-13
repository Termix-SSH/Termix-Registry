// Where each official plugin stands since Termix 27.1.0, and who took one
// over.
//
// official/lifecycle.json lists the ids built into core (with the core
// version that took them over) and notices, like a known security problem.
// Every other official plugin is no longer maintained ("unmaintained").
//
// official/adoptions.json holds hand offs: a community submission with
// "adopts": "<id>" takes over an unmaintained official plugin once the
// official online key signed the claim (scripts/trust/adopt.mjs). Sync puts
// the signed claim on the official entry as adoptedBy, and Termix only lets
// a community release replace an official id when that signature checks out.

import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { readSubmissions, root } from "./lib.mjs";
import { canonicalJson, chainSigned } from "./trust/lib.mjs";

export const ADOPTION_TYPE = "termix-adoption";
export const ADOPTION_REGISTRY = "community";
export const officialDir = path.join(root, "official");
export const communityDir = path.join(root, "community");

function readJson(file, fallback) {
  return fs.existsSync(file)
    ? JSON.parse(fs.readFileSync(file, "utf8"))
    : fallback;
}

export function loadLifecycle(dir = officialDir) {
  const raw = readJson(path.join(dir, "lifecycle.json"), {});
  return { builtIn: raw.builtIn ?? {}, notices: raw.notices ?? {} };
}

export function loadAdoptions(dir = officialDir) {
  return readJson(path.join(dir, "adoptions.json"), {});
}

export function saveAdoptions(dir, store) {
  const sorted = Object.fromEntries(
    Object.entries(store).sort(([a], [b]) => a.localeCompare(b)),
  );
  const next = `${JSON.stringify(sorted, null, 2)}\n`;
  const file = path.join(dir, "adoptions.json");
  if (fs.existsSync(file) && fs.readFileSync(file, "utf8") === next) {
    return false;
  }
  fs.writeFileSync(file, next);
  return true;
}

/** The core version that took the id over, or null. */
export function builtInSince(lifecycle, id) {
  for (const [version, ids] of Object.entries(lifecycle.builtIn)) {
    if (ids.includes(id)) return version;
  }
  return null;
}

export function statusOf(lifecycle, id) {
  return builtInSince(lifecycle, id) ? "built-in" : "unmaintained";
}

/** What an adoption signature covers, from a community submission. */
export function claimFor(submission) {
  return {
    id: submission.id,
    registry: ADOPTION_REGISTRY,
    repo: submission.repository,
    developer: submission.maintainers[0],
  };
}

function sameClaim(a, b) {
  return (
    a?.id === b?.id &&
    a?.registry === b?.registry &&
    a?.repo === b?.repo &&
    a?.developer === b?.developer
  );
}

/** The sha256 the official online key signs for a hand off. */
export function adoptionDigest(claim) {
  return crypto
    .createHash("sha256")
    .update(
      canonicalJson({
        type: ADOPTION_TYPE,
        id: claim.id,
        registry: claim.registry,
        repo: claim.repo,
        developer: claim.developer,
      }),
    )
    .digest();
}

/**
 * Why a submission may not use its id or its adopts field, or null.
 * base is the same file before the PR (null for a new one), official the
 * official index entry with that id.
 */
export function adoptionProblem({
  head,
  base,
  official,
  lifecycle,
  adoptions,
}) {
  if (head.adopts === undefined) {
    return official
      ? `${head.id} is an official plugin id. To take it over, add "adopts": "${head.id}"`
      : null;
  }
  if (head.adopts !== head.id) {
    return `adopts must be the plugin's own id, ${head.id}`;
  }
  if (!official) return `${head.id} is not an official plugin`;
  if (statusOf(lifecycle, head.id) !== "unmaintained") {
    return `${head.id} is built into Termix and can't be taken over`;
  }
  const taken = adoptions[head.id];
  if (taken && base?.adopts !== head.id) {
    return `${head.id} was already taken over by ${taken.developer}`;
  }
  return null;
}

/** Community submissions that adopt an official plugin, by id. */
export function adoptingSubmissions(dir = communityDir) {
  const out = new Map();
  for (const { submission } of readSubmissions(dir)) {
    if (submission.adopts && submission.adopts === submission.id) {
      out.set(submission.id, submission);
    }
  }
  return out;
}

/** The hand off sync may list: still submitted, same claim, signed. */
export function listedAdoption(id, adoptions, submissions, certs) {
  const stored = adoptions[id];
  const submission = submissions.get(id);
  if (!stored || !submission || !sameClaim(stored, claimFor(submission))) {
    return null;
  }
  const digest = adoptionDigest(stored);
  const signatures = (stored.signatures ?? []).filter((item) =>
    chainSigned(digest, item, certs),
  );
  if (signatures.length === 0) return null;
  return {
    registry: stored.registry,
    repo: stored.repo,
    developer: stored.developer,
    signatures,
  };
}

/**
 * An official index entry with its status, notice and hand off set from
 * the files above. Anything stale on the entry is replaced.
 */
export function applyLifecycle(
  plugin,
  { lifecycle, adoptions, submissions, certs },
) {
  const {
    status: _status,
    builtInSince: _since,
    notice: _notice,
    adoptedBy: _adoptedBy,
    versions,
    prereleases,
    gated,
    ...head
  } = plugin;
  const since = builtInSince(lifecycle, plugin.id);
  const notice = lifecycle.notices[plugin.id];
  const adoptedBy = since
    ? null
    : listedAdoption(plugin.id, adoptions, submissions, certs);
  return {
    ...head,
    status: since ? "built-in" : "unmaintained",
    ...(since ? { builtInSince: since } : {}),
    ...(typeof notice === "string" && notice ? { notice } : {}),
    ...(adoptedBy ? { adoptedBy } : {}),
    versions,
    ...(prereleases ? { prereleases } : {}),
    ...(gated ? { gated } : {}),
  };
}

/**
 * Whether a community index may list an official id: only the developer
 * the official index names, from the repo it names.
 */
export function adoptedInto(officialEntry, registry, repository) {
  const by = officialEntry?.adoptedBy;
  return Boolean(by && by.registry === registry && by.repo === repository);
}
