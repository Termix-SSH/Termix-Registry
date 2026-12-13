// Termix 26.11 and 26.12 servers read official/index.json from main. These
// run their own parser (copied by extract.mjs) on the index in this branch,
// so new fields like status and adoptedBy can never break them.

import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { root } from "../../scripts/lib.mjs";

const indexes = ["official", "community"].map((name) => ({
  name,
  raw: JSON.parse(fs.readFileSync(path.join(root, name, "index.json"), "utf8")),
}));

const cores = fs
  .readdirSync(import.meta.dirname)
  .filter((file) => /^core-v.+\.ts$/.test(file))
  .sort();

test("there are old cores to check", () => {
  assert.ok(cores.includes("core-v26.11.0.ts"));
  assert.ok(cores.includes("core-v26.12.1.ts"));
});

for (const file of cores) {
  for (const { name, raw } of indexes) {
    test(`${file} reads the ${name} index with every plugin and release`, async () => {
      const { parseRegistryIndex } = await import(`./${file}`);
      const parsed = parseRegistryIndex(structuredClone(raw));
      assert.equal(parsed.plugins.length, raw.plugins.length);
      for (const plugin of raw.plugins) {
        const got = parsed.plugins.find((entry) => entry.id === plugin.id);
        assert.ok(got, `${plugin.id} is missing`);
        const listed = (plugin.versions ?? []).filter(
          (entry) => !entry.version.includes("-"),
        ).length;
        assert.ok(got.versions.length >= listed, `${plugin.id} lost releases`);
      }
    });
  }

  test(`${file} ignores status, notice and adoptedBy`, async () => {
    const { parseRegistryIndex } = await import(`./${file}`);
    const official = structuredClone(indexes[0].raw);
    const plain = structuredClone(official);
    for (const plugin of plain.plugins) {
      delete plugin.status;
      delete plugin.builtInSince;
      delete plugin.notice;
      delete plugin.adoptedBy;
    }
    official.plugins[0].notice = "Known security problem";
    official.plugins[0].adoptedBy = {
      registry: "community",
      repo: "https://github.com/someone/Plugin-X",
      developer: "someone",
      signatures: [{ keyId: "0123456789abcdef", sig: "AAAA" }],
    };
    assert.deepEqual(parseRegistryIndex(official), parseRegistryIndex(plain));
  });
}
