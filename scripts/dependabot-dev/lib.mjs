// Pure helpers for the Dependabot to dev branch job. No network, no git.
import semver from "semver";

export const MARKER = "dependabot-dev";

/** Newest `dev-*` branch by version order, or null. */
export function newestDev(branches) {
  const devs = branches.filter((b) => /^dev-/.test(b));
  devs.sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  return devs.at(-1) ?? null;
}

/** The branch that carries one Dependabot PR's change onto a dev branch. */
export function mirrorBranch(dev, dependabotHead) {
  return `deps/${dev}/${dependabotHead.replace(/^dependabot\//, "")}`;
}

/** Copy branches whose dev branch is gone (released and deleted). */
export function staleCopies(heads) {
  const live = new Set(heads);
  return heads.filter((h) => {
    const dev = /^deps\/(dev-[^/]+)\//.exec(h)?.[1];
    return dev !== undefined && !live.has(dev);
  });
}

/** Hidden note in the mirror PR body that names the Dependabot PR and commit. */
export function mirrorNote(number, sha) {
  return `<!-- ${MARKER} pr=${number} sha=${sha} -->`;
}

export function readNote(body) {
  const m = String(body ?? "").match(
    new RegExp(`<!-- ${MARKER} pr=(\\d+) sha=([0-9a-f]+) -->`),
  );
  return m ? { number: Number(m[1]), sha: m[2] } : null;
}

const OK = new Set(["SUCCESS", "NEUTRAL", "SKIPPED"]);

/**
 * True when every check finished without failing. A PR with no checks
 * yet is not green, since CI may simply not have started.
 */
export function checksGreen(rollup) {
  const list = (rollup ?? []).filter(Boolean);
  if (!list.length) return false;
  return list.every((c) => {
    if (c.__typename === "StatusContext") return c.state === "SUCCESS";
    return c.status === "COMPLETED" && OK.has(c.conclusion);
  });
}

/** Reads `"name": "spec"` changes out of a package.json diff. */
export function specChanges(diff) {
  const news = {};
  for (const line of String(diff).split("\n")) {
    const m = line.match(/^\+\s+"([^"]+)":\s*"([^"]+)",?\s*$/);
    if (m && m[1] !== "version") news[m[1]] = m[2];
  }
  return news;
}

const SECTIONS = [
  "dependencies",
  "devDependencies",
  "optionalDependencies",
  "overrides",
];

function lowest(spec) {
  try {
    return semver.minVersion(spec.replace(/^npm:.*@/, ""))?.version ?? null;
  } catch {
    return null;
  }
}

/**
 * Applies the new specs to a package.json text. Only names the file
 * already has are changed, and never to a lower version.
 * Returns the new text, or null when nothing changed.
 */
export function applySpecs(text, news) {
  const pkg = JSON.parse(text);
  let changed = false;
  for (const [name, spec] of Object.entries(news)) {
    for (const sec of SECTIONS) {
      const cur = pkg[sec]?.[name];
      if (typeof cur !== "string" || cur === spec) continue;
      const cv = lowest(cur);
      const nv = lowest(spec);
      if (cv && nv && semver.gte(cv, nv)) continue;
      pkg[sec][name] = spec;
      changed = true;
    }
  }
  if (!changed) return null;
  const indent = text.match(/^(\s+)"/m)?.[1] ?? "  ";
  return JSON.stringify(pkg, null, indent) + (text.endsWith("\n") ? "\n" : "");
}

/** Package named in a lockfile only bump title ("bump undici from a to b"). */
export function lockOnlyName(title) {
  return String(title).match(/\bbump (\S+)(?: from| in |$)/)?.[1] ?? null;
}

const ACTION = /uses:\s*([\w./-]+)@[0-9a-f]{40}\s*#\s*v?([\d.]+)/;
const IMAGE =
  /^FROM\s+(?:--platform=\S+\s+)?([^\s:@]+):([^\s@]+)@sha256:[0-9a-f]{64}/;

/** Orders versions and image tags by their numbers; 0 when they have none. */
const order = (a, b) => a.localeCompare(b, "en", { numeric: true });

/**
 * Moves pinned actions and base images to the ones a diff adds, for when its
 * patch does not apply because dev pins something else. Never to an older
 * version. Returns null when the diff changes anything besides pins.
 */
export function applyPins(text, diff) {
  let out = text;
  for (const line of String(diff).split("\n")) {
    if (!/^\+(?!\+\+ )/.test(line)) continue;
    const added = line.slice(1);
    const action = ACTION.exec(added);
    const image = IMAGE.exec(added);
    if (action) {
      const [pin, name, version] = action;
      out = out.replace(new RegExp(ACTION, "g"), (old, n, v) =>
        n === name && order(v, version) < 0 ? pin : old,
      );
    } else if (image) {
      const [, name, tag] = image;
      const ref = added.match(/\S+@sha256:[0-9a-f]{64}/)[0];
      out = out.replace(
        /^(FROM\s+(?:--platform=\S+\s+)?)(\S+)/gm,
        (old, from, was) => {
          const [wasName, wasTag] = was.split("@")[0].split(":");
          return wasName === name && wasTag && order(wasTag, tag) <= 0
            ? from + ref
            : old;
        },
      );
    } else {
      return null;
    }
  }
  return out;
}

/** The body without the folded release notes, which quote other projects. */
function withoutDetails(body) {
  let text = String(body ?? "");
  let last;
  do {
    last = text;
    text = text.replace(/<details>(?:(?!<details>)[\s\S])*?<\/details>/g, "");
  } while (text !== last);
  return text;
}

/** True when any update in a Dependabot PR changes a major version. */
export function isMajor(pr) {
  const re =
    /^(?:chore(?:\([^)]*\))?: )?(?:bumps?|updates) .*? from v?(\d+)[^\s]* to v?(\d+)/gim;
  const text = `${pr.title}\n${withoutDetails(pr.body)}`;
  return [...text.matchAll(re)].some((m) => m[1] !== m[2]);
}

/**
 * Decides what to do with one Dependabot PR.
 * `mirror` is the mirror PR for the current dev branch, if any.
 * A major update is never merged here: a person merges it (or its copy).
 */
export function decide({ pr, dev, mirror }) {
  const major = isMajor(pr);
  if (!dev) {
    if (major) return { kind: "wait" };
    if (pr.mergeable === "MERGEABLE" && checksGreen(pr.checks))
      return { kind: "merge-dependabot" };
    return { kind: "wait" };
  }
  if (!mirror) return { kind: "build" };
  if (mirror.state === "MERGED")
    return { kind: "close-dependabot", via: mirror };
  if (mirror.state === "CLOSED") return { kind: "build" };
  const note = readNote(mirror.body);
  if (!note || note.sha !== pr.headSha) return { kind: "rebuild" };
  if (mirror.mergeable === "CONFLICTING") return { kind: "rebuild" };
  if (!major && mirror.mergeable === "MERGEABLE" && checksGreen(mirror.checks))
    return { kind: "merge-mirror" };
  return { kind: "wait" };
}

/**
 * Update branches nothing uses any more: a dependabot/ or deps/ branch with no
 * open PR whose last commit is older than minAgeMs. The age check leaves alone
 * a branch whose PR is about to be opened.
 */
export function prunable(branches, openHeads, now, minAgeMs = 60 * 60 * 1000) {
  const open = new Set(openHeads);
  return branches
    .filter((b) => /^(dependabot|deps)\//.test(b.name) && !open.has(b.name))
    .filter((b) => now - Date.parse(b.date) > minAgeMs)
    .map((b) => b.name);
}
