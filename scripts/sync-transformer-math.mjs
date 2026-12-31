import {spawnSync} from "node:child_process";
import {lstat, mkdir, readdir, readFile, writeFile} from "node:fs/promises";
import {resolve} from "node:path";
import {fileURLToPath} from "node:url";
import vm from "node:vm";

const [annPath, mode, ...extra] = process.argv.slice(2);
if (!annPath || (mode !== undefined && mode !== "--check") || extra.length) {
  console.error("Usage: node scripts/sync-transformer-math.mjs /path/to/ANN [--check]");
  process.exit(2);
}

// Parse modules without executing browser code. Keep the normal sync command flag-free.
if (!vm.SourceTextModule) {
  const child = spawnSync(process.execPath, [
    "--experimental-vm-modules", "--disable-warning=ExperimentalWarning",
    fileURLToPath(import.meta.url), ...process.argv.slice(2),
  ], {stdio: "inherit"});
  if (child.error) throw child.error;
  process.exit(child.status ?? 1);
}

const check = mode === "--check";
const source = resolve(annPath, "visualizer/static");
const destination = fileURLToPath(new URL("../transformer-math", import.meta.url));
const repository = "https://github.com/xuhaibin-cs/ann";
const quickStart = repository + "#quick-start";

function replaceOne(text, original, replacement) {
  const start = text.indexOf(original);
  if (start === -1 || text.indexOf(original, start + original.length) !== -1) {
    throw new Error("Expected one upstream match for: " + original.split("\n")[0]);
  }
  return text.slice(0, start) + replacement + text.slice(start + original.length);
}

function adaptCoursePage(html) {
  html = replaceOne(html,
    '<a class="brand" href="../index.html?view=transformer">',
    '<a class="brand" href="../" aria-label="MiniANN, return to the personal homepage" data-zh-label="MiniANN，返回个人网站首页">');
  html = replaceOne(html,
    '<a href="../index.html?view=transformer" data-zh="模型实验室">Model Lab</a>',
    `<a href="${repository}" data-zh="ANN 项目">ANN on GitHub</a>`);
  html = replaceOne(html,
    '<a id="related-lab" href="../index.html?view=transformer" data-zh="在模型实验室查看 Transformer →">Inspect the Transformer in the lab →</a>',
    `<a id="related-lab" href="${quickStart}" data-zh="在自己的电脑上启动模型实验室 →">Set up the Model Lab on your computer →</a>`);
  return replaceOne(html,
    '  </section>\n  <nav class="pipeline"',
    '    <p data-zh="本课程在浏览器中运行。模型实验室是另一项功能，需要在自己的电脑上启动。">This course runs in your browser. The separate Model Lab runs on your own computer.</p>\n  </section>\n  <nav class="pipeline"');
}

function adaptCourseScript(js) {
  const localLab = [
    '  const related = $("related-lab");',
    '  const training = id === "loss" || id === "gradient";',
    '  related.href = training ? "../index.html?view=training" : "../index.html?view=transformer";',
    '  related.textContent = training ? t("Train the full model in the lab →", "在模型实验室训练完整模型 →")',
    '    : id === "generation" ? t("Generate text in the lab →", "在模型实验室逐步生成文本 →")',
    '    : t("Inspect the Transformer in the lab →", "在模型实验室查看 Transformer →");',
    '',
  ].join("\n");
  return replaceOne(js, localLab, "");
}

function adaptCurriculum(js) {
  js = replaceOne(js, "Use the lab to sample and append tokens.",
    "Set up the local Model Lab to sample and append tokens.");
  return replaceOne(js, "采样和连续追加可在模型实验室观察。",
    "启动本地模型实验室后，可观察采样和连续追加。");
}

const files = [
  "index.html", "favicon.svg", "transformer.css", "transformer.js",
  "transformer-curriculum.js", "transformer-map.js", "transformer-paper.js", "transformer-math.js",
];
const course = new Map();
for (const name of files) {
  let text = await readFile(resolve(source, "math", name), "utf8");
  if (name === "index.html") text = adaptCoursePage(text);
  if (["transformer.js", "transformer-map.js", "transformer-paper.js"].includes(name)) {
    text = replaceOne(text, '"../core/language.js"', '"./language.js"');
  }
  if (name === "transformer.js") text = adaptCourseScript(text);
  if (name === "transformer-curriculum.js") text = adaptCurriculum(text);
  course.set(name, text);
}
course.set("language.js", await readFile(resolve(source, "core/language.js"), "utf8"));


const bundleUrl = new URL("https://course.invalid/transformer-math/");

function requireResource(owner, reference, module = false) {
  const target = reference.trim();
  if (!target || (!module && (target.startsWith("#") || target.startsWith("data:")))) return;
  if (module && !target.startsWith("./") && !target.startsWith("../")) {
    throw new Error(`${owner}: expected a relative module import, found ${target}`);
  }
  const url = new URL(target, new URL(owner, bundleUrl));
  const path = decodeURIComponent(url.pathname);
  if (url.origin !== bundleUrl.origin || !path.startsWith(bundleUrl.pathname)) {
    throw new Error(`${owner}: resource ${target} is outside transformer-math/.`);
  }
  const name = path.slice(bundleUrl.pathname.length);
  if (!course.has(name)) {
    throw new Error(`${owner}: missing generated resource ${target}. Update the course asset list or fix the upstream reference.`);
  }
}

function validateMarkup(owner, text) {
  const resources = /<(?:link|script|img|source|video|audio|track|iframe|embed|object|image|use)\b[^>]*>/gi;
  const attribute = /\s(?:src|href|xlink:href|poster|data|srcset|imagesrcset)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/gi;
  for (const [tag] of text.matchAll(resources)) {
    for (const match of tag.matchAll(attribute)) {
      const value = match[1] ?? match[2] ?? match[3];
      if (/^\s*(?:image)?srcset\s*=/i.test(match[0])) {
        if (/(?:^|,)\s*data:/i.test(value)) {
          throw new Error(`${owner}: data URLs in srcset are not supported by the resource check.`);
        }
        for (const candidate of value.split(",")) {
          requireResource(owner, candidate.trim().split(/\s+/)[0]);
        }
      } else {
        requireResource(owner, value);
      }
    }
  }
  if (/<script\b[^>]*>\s*[^<\s][\s\S]*?<\/script\s*>/i.test(text)) {
    throw new Error(`${owner}: inline scripts are not supported by the course resource check. Use a listed JavaScript asset.`);
  }
}

function validateStyles(owner, text) {
  const css = text.replace(/\/\*[\s\S]*?\*\//g, "");
  const resources = /\burl\(\s*(?:"([^"]*)"|'([^']*)'|([^\s)]+))\s*\)|@import\s+(?:"([^"]*)"|'([^']*)')/gi;
  for (const [, dquoted, squoted, bare, doubleImport, singleImport] of css.matchAll(resources)) {
    requireResource(owner, dquoted ?? squoted ?? bare ?? doubleImport ?? singleImport);
  }
}

function validateCourse() {
  for (const [name, text] of course) {
    if (name.endsWith(".js")) {
      const module = new vm.SourceTextModule(text, {identifier: name});
      const dependencies = module.moduleRequests?.map(request => request.specifier) ?? module.dependencySpecifiers;
      for (const specifier of dependencies) requireResource(name, specifier, true);
      if (/\bimport\s*(?:(?:\/\*[\s\S]*?\*\/|\/\/[^\r\n]*(?:\r?\n|$))\s*)*\(/.test(text)) {
        throw new Error(`${name}: dynamic imports are not supported by the course resource check. Use a static import or update the sync validator.`);
      }
    } else if (name.endsWith(".html") || name.endsWith(".svg")) {
      validateMarkup(name, text);
    } else if (name.endsWith(".css")) {
      validateStyles(name, text);
    }
  }
}

async function validateDestination() {
  const folder = await lstat(destination).catch(error => {
    if (error.code === "ENOENT") return null;
    throw error;
  });
  if (!folder) return;
  if (!folder.isDirectory()) throw new Error("transformer-math/ must be a regular directory.");
  const entries = await readdir(destination, {withFileTypes: true});
  const unexpected = entries.filter(entry => !entry.isFile() || !course.has(entry.name));
  if (unexpected.length) {
    const names = unexpected.map(entry => entry.name).sort().join(", ");
    throw new Error("Unexpected entries in transformer-math/: " + names +
      ". Review and move or remove them before syncing. No files were deleted.");
  }
}

try {
  validateCourse();
  await validateDestination();
} catch (error) {
  console.error(error.message);
  process.exit(1);
}

if (check) {
  let matches = true;
  for (const [name, text] of course) {
    const actual = await readFile(resolve(destination, name), "utf8").catch(error => {
      if (error.code === "ENOENT") return null;
      throw error;
    });
    if (actual !== text) {
      console.error("Static course differs: " + name);
      matches = false;
    }
  }
  if (!matches) process.exitCode = 1;
  else console.log("Static course matches the ANN source and Pages adaptations.");
} else {
  await mkdir(destination, {recursive: true});
  for (const [name, text] of course) await writeFile(resolve(destination, name), text);
  console.log(`Synced ${course.size} assets to transformer-math/.`);
}
