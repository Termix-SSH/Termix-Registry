// Pure helpers for the release gate (release-gate.yml), kept apart so they
// can be tested without GitHub or vitest.
import fs from "node:fs";
import path from "node:path";

/** CodeQL alerts opened before this day are the old backlog: listed, not blocking. */
export const CODE_SCANNING_BASELINE = "2026-11-14";

const BLOCKING = new Set(["high", "critical"]);
const TEST_FILE =
  /^GHSA-[a-z0-9]{4}-[a-z0-9]{4}-[a-z0-9]{4}\.test\.(ts|tsx|js|mjs|cjs)$/;
const SKIP_DIRS = new Set([
  "node_modules",
  "dist",
  ".git",
  "coverage",
  "release",
]);
// Anything that would let a regression test stop running without failing
const SKIPPERS =
  /\b(?:it|test|describe|suite|bench)\s*\.\s*(?:skip|only|todo|skipIf|runIf|fails)\b|\b(?:xit|xtest|xdescribe)\s*\(|\bctx\s*\.\s*skip\s*\(|\bcontext\s*\.\s*skip\s*\(/;

/** Every GHSA-xxxx-xxxx-xxxx.test.* file under a repo, relative and sorted. */
export function findGhsaTests(root) {
  const out = [];
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (entry.isDirectory()) {
        if (!SKIP_DIRS.has(entry.name)) walk(path.join(dir, entry.name));
      } else if (TEST_FILE.test(entry.name)) {
        out.push(
          path
            .relative(root, path.join(dir, entry.name))
            .split(path.sep)
            .join("/"),
        );
      }
    }
  };
  walk(root);
  return out.sort();
}

/** Lines in a test file that skip, focus or mark tests, which the gate refuses. */
export function skipMarkers(text) {
  const hits = [];
  text.split("\n").forEach((line, i) => {
    const code = line
      .replace(/(["'`])(?:\\.|(?!\1).)*\1/g, '""')
      .replace(/\/\/.*$/, "");
    if (SKIPPERS.test(code)) hits.push({ line: i + 1, text: line.trim() });
  });
  return hits;
}

/**
 * Checks a vitest JSON report: every expected file ran, every test in it
 * passed and nothing was skipped or left as todo.
 */
export function checkVitestReport(report, expected, root) {
  const problems = [];
  const norm = (p) => path.relative(root, p).split(path.sep).join("/");
  const byFile = new Map();
  for (const r of report?.testResults ?? []) byFile.set(norm(r.name), r);
  for (const file of expected) {
    const result = byFile.get(file);
    if (!result) {
      problems.push(`${file} did not run`);
      continue;
    }
    const tests = result.assertionResults ?? [];
    if (tests.length === 0) problems.push(`${file} has no tests`);
    for (const t of tests) {
      if (t.status !== "passed")
        problems.push(`${file}: "${t.fullName ?? t.title}" ${t.status}`);
    }
    if (
      result.status !== "passed" &&
      tests.every((t) => t.status === "passed")
    ) {
      problems.push(
        `${file} failed: ${String(result.message ?? "").split("\n")[0]}`,
      );
    }
  }
  return problems;
}

/** Splits open code scanning alerts into ones that block the release and the old backlog. */
export function triageAlerts(alerts, since = CODE_SCANNING_BASELINE) {
  const blocking = [];
  const backlog = [];
  for (const a of alerts) {
    if (a.state !== "open") continue;
    if (!BLOCKING.has(a.rule?.security_severity_level)) continue;
    if (String(a.created_at).slice(0, 10) >= since) blocking.push(a);
    else backlog.push(a);
  }
  return { blocking, backlog };
}

export function describeAlert(a) {
  const loc = a.most_recent_instance?.location;
  const where = loc?.path ? `${loc.path}:${loc.start_line ?? 0}` : "repository";
  return `#${a.number} ${a.rule?.security_severity_level} ${a.rule?.id} at ${where} (${a.html_url})`;
}

/**
 * Reads the argus lab's "Lab" check runs on the release commit. A red run
 * blocks; no run, or one that is not finished or green, only warns, since the
 * lab can lag behind a release.
 */
export function labVerdict(checkRuns) {
  const lab = checkRuns
    .filter((c) => c.name === "Lab" && c.status === "completed")
    .sort((a, b) =>
      String(b.completed_at).localeCompare(String(a.completed_at)),
    )[0];
  if (!lab)
    return { block: false, warn: "The lab has not tested this commit." };
  if (lab.conclusion === "failure") {
    return {
      block: true,
      message:
        `The lab run on this commit is red: ${lab.output?.title ?? ""} ${lab.html_url ?? ""}`.trim(),
    };
  }
  if (lab.conclusion !== "success") {
    return {
      block: false,
      warn: `The lab run on this commit ended ${lab.conclusion}.`,
    };
  }
  return { block: false, ok: `The lab run on this commit is green.` };
}

// Commits core's Release workflow adds on top of the tested dev head before
// the gate runs. Only these may sit between a release candidate and the
// released commit.
const BOOKKEEPING = [
  /^chore: update translations and plugin pins$/,
  /^chore: lint, format, and bump version to v?\d+\.\d+\.\d+(-[0-9A-Za-z.]+)?$/,
  /^Merge (remote-tracking branch 'origin\/main'|branch 'main')( of \S+)?( into \S+)?$/,
];

/** True for a commit message core's Release workflow writes itself. */
export function isBookkeeping(message) {
  const first = String(message ?? "")
    .split("\n")[0]
    .trim();
  return BOOKKEEPING.some((re) => re.test(first));
}

/** Newest finished check run with this name, or undefined. */
function newest(checkRuns, name) {
  return (checkRuns ?? [])
    .filter((c) => c.name === name && c.status === "completed")
    .sort((a, b) =>
      String(b.completed_at).localeCompare(String(a.completed_at)),
    )[0];
}

/**
 * Reads the "Lab release" check the argus lab posts on a release candidate.
 * `chain` starts at the released commit and follows first parents:
 * [{ sha, message, checkRuns }]. The first commit with a finished check
 * decides; commits without one may only be Release bookkeeping. Anything but
 * a green check blocks.
 */
export function labReleaseVerdict(chain, channel = "") {
  for (const [i, commit] of chain.entries()) {
    const check = newest(commit.checkRuns, "Lab release");
    if (check) {
      const where =
        i === 0
          ? "this commit"
          : `${commit.sha.slice(0, 7)} (${i} Release bookkeeping commit${i > 1 ? "s" : ""} below the released one)`;
      const level = channel.toLowerCase();
      if (
        level &&
        check.conclusion === "success" &&
        check.output?.title !== `Lab release (${level}): success`
      )
        return {
          block: true,
          message: `Request a ${level} Lab run for ${where}.`,
        };
      if (check.conclusion === "success")
        return {
          block: false,
          ok: `The Lab release check on ${where} is green.`,
        };
      return {
        block: true,
        message:
          `The Lab release check on ${where} ended ${check.conclusion}: ${check.output?.title ?? ""} ${check.html_url ?? ""}`.trim(),
      };
    }
    if (!isBookkeeping(commit.message)) break;
  }
  return {
    block: true,
    message:
      "No Lab release check on this commit. Request a release candidate first (Lab run workflow, kind beta or stable) and wait for it, or give lab-override a reason.",
  };
}

/** A reason typed into the release workflow, on one line. */
export function overrideReason(text) {
  return String(text ?? "")
    .replace(/[\r\n]+/g, " ")
    .replace(/::/g, ": ")
    .trim()
    .slice(0, 300);
}
