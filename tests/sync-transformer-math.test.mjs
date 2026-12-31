import assert from "node:assert/strict";
import {spawnSync} from "node:child_process";
import {appendFile, cp, mkdir, mkdtemp, readFile, rm, writeFile} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join, resolve} from "node:path";
import {test} from "node:test";
import {fileURLToPath} from "node:url";

const annSource = process.env.ANN_SOURCE_DIR
  ? resolve(process.env.ANN_SOURCE_DIR)
  : fileURLToPath(new URL("../../ANN/", import.meta.url));

async function fixture(t) {
  const root = await mkdtemp(join(tmpdir(), "transformer-math-sync-"));
  t.after(() => rm(root, {recursive: true, force: true}));
  const ann = join(root, "ANN");
  const staticDir = join(ann, "visualizer", "static");
  const site = join(root, "site");
  const output = join(site, "transformer-math");
  const scripts = join(site, "scripts");
  await mkdir(join(staticDir, "core"), {recursive: true});
  await mkdir(scripts, {recursive: true});
  await Promise.all([
    cp(join(annSource, "visualizer", "static", "math"), join(staticDir, "math"), {recursive: true}),
    cp(join(annSource, "visualizer", "static", "core", "language.js"), join(staticDir, "core", "language.js")),
    cp(new URL("../scripts/sync-transformer-math.mjs", import.meta.url), join(scripts, "sync-transformer-math.mjs")),
  ]);

  function sync(...args) {
    const command = spawnSync(process.execPath, [join(scripts, "sync-transformer-math.mjs"), ann, ...args], {encoding: "utf8"});
    if (command.error) throw command.error;
    return command;
  }

  const initial = sync();
  assert.equal(initial.status, 0, initial.stderr);
  const baseline = sync("--check");
  assert.equal(baseline.status, 0, baseline.stderr);
  return {upstream: join(staticDir, "math"), output, sync};
}

test("an upstream relative import outside the copied asset list fails before writing", async t => {
  const {upstream, output, sync} = await fixture(t);
  const generated = join(output, "transformer.js");
  const before = await readFile(generated, "utf8");
  await appendFile(join(upstream, "transformer.js"), '\nimport "./extra.js";\n');
  await writeFile(join(upstream, "extra.js"), "export const extra = 1;\n");

  for (const args of [[], ["--check"]]) {
    const result = sync(...args);
    assert.equal(result.status, 1, result.stdout);
    assert.match(result.stderr, /transformer\.js: missing generated resource \.\/extra\.js/);
    assert.equal(await readFile(generated, "utf8"), before);
    await assert.rejects(readFile(join(output, "extra.js")), {code: "ENOENT"});
  }
});

test("a missing stylesheet resource reports the referring file", async t => {
  const {upstream, output, sync} = await fixture(t);
  const css = join(output, "transformer.css");
  const before = await readFile(css, "utf8");
  await appendFile(join(upstream, "transformer.css"), '\n.hero { background-image: url("./missing.webp"); }\n');

  const result = sync();
  assert.equal(result.status, 1, result.stdout);
  assert.match(result.stderr, /transformer\.css: missing generated resource \.\/missing\.webp/);
  assert.equal(await readFile(css, "utf8"), before);
});

test("all explicitly listed image source candidates must be bundled", async t => {
  const {upstream, sync} = await fixture(t);
  await appendFile(join(upstream, "index.html"),
    '\n<img src="./favicon.svg" srcset="./favicon.svg 1x, ./missing.svg 2x" alt="">\n');

  const result = sync("--check");
  assert.equal(result.status, 1, result.stdout);
  assert.match(result.stderr, /index\.html: missing generated resource \.\/missing\.svg/);
});

test("unexpected output files fail validation and are left intact", async t => {
  const {output, sync} = await fixture(t);
  const stale = join(output, "stale.js");
  const content = "// A file that needs manual review.\n";
  await writeFile(stale, content);

  for (const args of [["--check"], []]) {
    const result = sync(...args);
    assert.equal(result.status, 1, result.stdout);
    assert.match(result.stderr, /Unexpected entries in transformer-math\/: stale\.js/);
    assert.match(result.stderr, /Review and move or remove/);
    assert.equal(await readFile(stale, "utf8"), content);
  }
});
