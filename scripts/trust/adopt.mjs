// Signs the hand off of each official plugin a merged community submission
// takes over ("adopts": "<id>") with the official online key, and drops hand
// offs whose submission is gone or no longer adopts. Run by adopt.yml in
// the release environment, so a person approves every new signature.
//
//   TERMIX_PLUGIN_ONLINE_KEY=... node scripts/trust/adopt.mjs
//   node scripts/trust/adopt.mjs --check   # exit 2 when something needs signing

import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import { loadPrivateKey } from "../lib.mjs";
import {
  adoptingSubmissions,
  adoptionDigest,
  claimFor,
  communityDir,
  loadAdoptions,
  loadLifecycle,
  officialDir,
  saveAdoptions,
  statusOf,
} from "../lifecycle.mjs";
import { indexCerts } from "./index-chain.mjs";
import { chainSign, chainSigned, loadRevocations } from "./lib.mjs";

function officialIds(dir) {
  const index = JSON.parse(
    fs.readFileSync(path.join(dir, "index.json"), "utf8"),
  );
  return new Set(index.plugins.map((plugin) => plugin.id));
}

/**
 * What the store should hold: every adopting submission whose official
 * plugin is still unmaintained, with signatures kept only for the same claim.
 */
export function plannedAdoptions({
  official = officialDir,
  community = communityDir,
  revocations = loadRevocations("community"),
} = {}) {
  const store = loadAdoptions(official);
  const lifecycle = loadLifecycle(official);
  const ids = officialIds(official);
  // A community plugin pulled for good never gets the official hand off.
  const revoked = new Set(
    (revocations?.signed?.plugins ?? []).map((item) => item.id),
  );
  const next = {};
  for (const [id, submission] of adoptingSubmissions(community)) {
    if (!ids.has(id) || statusOf(lifecycle, id) !== "unmaintained") continue;
    if (revoked.has(id)) continue;
    const claim = claimFor(submission);
    const old = store[id];
    const same =
      old &&
      old.repo === claim.repo &&
      old.developer === claim.developer &&
      old.registry === claim.registry;
    next[id] = { ...claim, signatures: same ? (old.signatures ?? []) : [] };
  }
  return { store, next };
}

/** Signs every planned hand off this key has not signed yet. */
export function signAdoptions(next, privateKey, certs, sign = chainSign) {
  let added = 0;
  for (const entry of Object.values(next)) {
    const digest = adoptionDigest(entry);
    const { keyId, sig } = sign(digest, privateKey, {
      tier: "official",
      role: "plugins",
    });
    if (entry.signatures.some((item) => item.keyId === keyId)) continue;
    if (!chainSigned(digest, { keyId, sig }, certs)) {
      throw new Error(`the signature for ${entry.id} does not check out`);
    }
    entry.signatures = [
      ...entry.signatures.filter((item) => chainSigned(digest, item, certs)),
      { keyId, sig },
    ];
    added++;
  }
  return added;
}

/** Whether any planned hand off has no valid signature yet, or one went away. */
export function needsSigning(store, next, certs) {
  if (Object.keys(store).some((id) => !next[id])) return true;
  return Object.values(next).some(
    (entry) =>
      !entry.signatures.some((item) =>
        chainSigned(adoptionDigest(entry), item, certs),
      ),
  );
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === path.resolve(import.meta.filename)
) {
  const certs = indexCerts("official");
  const { store, next } = plannedAdoptions();
  if (process.argv.includes("--check")) {
    const needed = needsSigning(store, next, certs);
    console.log(needed ? "adoptions need signing" : "adoptions are signed");
    process.exit(needed ? 2 : 0);
  }
  const key = loadPrivateKey(process.env.TERMIX_PLUGIN_ONLINE_KEY);
  if (!key) throw new Error("TERMIX_PLUGIN_ONLINE_KEY is not set");
  const added = signAdoptions(next, key, certs);
  const dropped = Object.keys(store).filter((id) => !next[id]);
  saveAdoptions(officialDir, next);
  console.log(
    `adoptions: signed ${added}, dropped ${dropped.length ? dropped.join(", ") : "none"}`,
  );
}
