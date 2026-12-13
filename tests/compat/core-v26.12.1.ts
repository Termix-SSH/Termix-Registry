// Copied from Termix v26.12.1 by tests/compat/extract.mjs. Do not edit.
// prettier-ignore
import crypto from "node:crypto";
import semver from "semver";

const YOUTUBE_ID = /^[A-Za-z0-9_-]{11}$/;
const YOUTUBE_HOSTS = new Set([
  "youtube.com",
  "www.youtube.com",
  "m.youtube.com",
  "youtu.be",
  "youtube-nocookie.com",
  "www.youtube-nocookie.com",
]);
export const MAX_FEATURES = 20;
export const MAX_FEATURE_LENGTH = 160;
export function pluginFeatures(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter(
      (f): f is string =>
        typeof f === "string" &&
        f.trim().length > 0 &&
        f.length <= MAX_FEATURE_LENGTH,
    )
    .map((f) => f.trim())
    .slice(0, MAX_FEATURES);
}
export function youtubeVideoId(value: unknown): string | null {
  if (typeof value !== "string") return null;
  let url: URL;
  try {
    url = new URL(value.trim());
  } catch {
    return null;
  }
  if (url.protocol !== "https:" || url.username || url.password) return null;
  const host = url.hostname.toLowerCase();
  if (!YOUTUBE_HOSTS.has(host)) return null;

  let id: string | null | undefined;
  if (host === "youtu.be") {
    id = url.pathname.slice(1);
  } else if (url.pathname === "/watch") {
    id = url.searchParams.get("v");
  } else {
    id = /^\/(?:embed|shorts|live)\/([^/]+)\/?$/.exec(url.pathname)?.[1];
  }
  return id && YOUTUBE_ID.test(id) ? id : null;
}
export function pluginDocsUrl(value: unknown): string | null {
  if (typeof value !== "string") return null;
  try {
    const url = new URL(value.trim());
    if (url.protocol !== "https:") return null;
    return url.toString().replace(/\/$/, "");
  } catch {
    return null;
  }
}

const SPKI_PREFIX = Buffer.from("302a300506032b6570032100", "hex");
function toPublicKey(base64: string): crypto.KeyObject | null {
  const raw = Buffer.from(base64, "base64");
  if (raw.length !== 32) return null;
  try {
    return crypto.createPublicKey({
      key: Buffer.concat([SPKI_PREFIX, raw]),
      format: "der",
      type: "spki",
    });
  } catch {
    return null;
  }
}
export function isPluginPublicKey(value: unknown): value is string {
  return (
    typeof value === "string" &&
    /^[A-Za-z0-9+/]{43}=$/.test(value) &&
    toPublicKey(value) !== null
  );
}

export const OFFICIAL_REGISTRY_ID = "official";
const MAX_NOTES_LENGTH = 20_000;
const ID_PATTERN = /^[a-z0-9][a-z0-9-]*$/;
function asString(value: unknown): string | undefined {
  return typeof value === "string" ? value : undefined;
}
const MAX_CHAIN_SIGNATURES = 4;
function parseChain(
  raw: unknown,
  certs: ReadonlyMap<string, KeyCertificate>,
): SignatureEnvelope[] {
  if (!Array.isArray(raw)) return [];
  const out: SignatureEnvelope[] = [];
  for (const item of raw.slice(0, MAX_CHAIN_SIGNATURES)) {
    const entry = item as Record<string, unknown> | null;
    const keyId = asString(entry?.keyId);
    const sig = asString(entry?.sig);
    const cert = keyId ? certs.get(keyId) : undefined;
    if (keyId && sig && cert) out.push({ v: 2, keyId, sig, cert });
  }
  return out;
}
function parseCerts(raw: unknown): Map<string, KeyCertificate> {
  const certs = new Map<string, KeyCertificate>();
  if (!Array.isArray(raw)) return certs;
  for (const item of raw.slice(0, 20)) {
    const keyId = (item as KeyCertificate | null)?.signed?.keyId;
    if (typeof keyId === "string") certs.set(keyId, item as KeyCertificate);
  }
  return certs;
}
function parseVersion(
  raw: unknown,
  certs: ReadonlyMap<string, KeyCertificate> = new Map(),
): RegistryVersion | null {
  if (!raw || typeof raw !== "object") return null;
  const entry = raw as Record<string, unknown>;
  const version = asString(entry.version);
  const url = asString(entry.url);
  const sha256 = asString(entry.sha256);
  const signature = asString(entry.signature) ?? "";
  const chain = parseChain(entry.signatures, certs);
  if (
    !version ||
    !semver.valid(version) ||
    !url ||
    !sha256 ||
    (!signature && chain.length === 0)
  ) {
    return null;
  }
  if (!/^[a-f0-9]{64}$/i.test(sha256)) return null;
  const engine = entry.engine as Record<string, unknown> | undefined;
  const engineApi = asString(engine?.api);
  const engineTermix = asString(engine?.termix);
  try {
    if (new URL(url).protocol !== "https:") return null;
  } catch {
    return null;
  }
  const provenanceUrl = asString(
    (entry.provenance as Record<string, unknown> | undefined)?.url,
  );
  let provenance: { url: string } | undefined;
  try {
    if (provenanceUrl && new URL(provenanceUrl).protocol === "https:") {
      provenance = { url: provenanceUrl };
    }
  } catch {
    // An unreadable link counts as none.
  }
  return {
    version,
    api: asString(entry.api) ?? "",
    ...(engineApi && engineTermix
      ? { engine: { api: engineApi, termix: engineTermix } }
      : {}),
    url,
    sha256: sha256.toLowerCase(),
    signature,
    chain,
    size: typeof entry.size === "number" ? entry.size : 0,
    capabilities: Array.isArray(entry.capabilities)
      ? entry.capabilities.filter((c): c is string => typeof c === "string")
      : [],
    releaseNotesUrl: asString(entry.releaseNotesUrl),
    notes: asString(entry.notes)?.slice(0, MAX_NOTES_LENGTH),
    publishedAt: asString(entry.publishedAt),
    ...(provenance ? { provenance } : {}),
  };
}
export function parseRegistryIndex(raw: unknown): RegistryIndex {
  if (!raw || typeof raw !== "object") {
    throw new Error("registry index is not an object");
  }
  const index = raw as Record<string, unknown>;
  if (!Array.isArray(index.plugins)) {
    throw new Error("registry index has no plugins list");
  }

  const certs = parseCerts(index.certs);
  const plugins: RegistryPlugin[] = [];
  for (const item of index.plugins) {
    if (!item || typeof item !== "object") continue;
    const entry = item as Record<string, unknown>;
    const id = asString(entry.id);
    if (!id || !ID_PATTERN.test(id)) continue;
    const parseList = (list: unknown) =>
      (Array.isArray(list) ? list : [])
        .map((raw) => parseVersion(raw, certs))
        .filter((v): v is RegistryVersion => v !== null)
        .sort((a, b) => semver.rcompare(a.version, b.version));
    // gated holds releases that need a newer Termix than builds which skip
    // the engine.termix check, so only builds that check it read the list.
    const gated = parseList(entry.gated);
    const versions = [...parseList(entry.versions), ...gated]
      .filter((v) => !semver.prerelease(v.version))
      .sort((a, b) => semver.rcompare(a.version, b.version));
    const prereleases = [...parseList(entry.prereleases), ...gated]
      .filter((v) => semver.prerelease(v.version))
      .sort((a, b) => semver.rcompare(a.version, b.version))
      .map((v) => ({ ...v, prerelease: true }));
    if (versions.length === 0 && prereleases.length === 0) continue;
    plugins.push({
      id,
      name: asString(entry.name) ?? id,
      description: asString(entry.description) ?? "",
      author: asString(entry.author) ?? "",
      category: asString(entry.category) ?? "",
      repository: asString(entry.repository),
      icon: asString(entry.icon),
      videoId: youtubeVideoId(entry.video) ?? undefined,
      features: pluginFeatures(entry.features),
      docs: pluginDocsUrl(entry.docs) ?? undefined,
      contributes: Array.isArray(entry.contributes)
        ? entry.contributes
            .filter(
              (kind): kind is string =>
                typeof kind === "string" && /^[A-Za-z]+$/.test(kind),
            )
            .slice(0, 50)
        : [],
      versions,
      prereleases,
    });
  }

  return {
    registry: asString(index.registry) ?? OFFICIAL_REGISTRY_ID,
    name: asString(index.name) ?? "",
    updatedAt: asString(index.updatedAt),
    publicKey: isPluginPublicKey(index.publicKey) ? index.publicKey : undefined,
    plugins,
  };
}
