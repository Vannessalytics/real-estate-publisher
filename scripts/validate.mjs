import fs from "node:fs/promises";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const manifest = JSON.parse(await fs.readFile(path.join(root, "manifest.json"), "utf8"));
const referenced = new Set([
  manifest.background?.service_worker,
  manifest.action?.default_popup,
  manifest.side_panel?.default_path,
  ...manifest.content_scripts.flatMap(script => [...(script.js || []), ...(script.css || [])])
].filter(Boolean));

let failed = false;
for (const relative of referenced) {
  try { await fs.access(path.join(root, relative)); }
  catch { console.error(`Missing manifest reference: ${relative}`); failed = true; }
}

const jsFiles = await walk(root).then(files => files.filter(file => file.endsWith(".js") || file.endsWith(".mjs")));
for (const file of jsFiles) {
  if (file.includes(`${path.sep}legacy${path.sep}`)) continue;
  const result = spawnSync(process.execPath, ["--check", file], { encoding: "utf8" });
  if (result.status !== 0) {
    console.error(`Syntax error in ${path.relative(root, file)}:\n${result.stderr}`);
    failed = true;
  }
}

if (failed) process.exit(1);
console.log(`Validated manifest references and syntax for ${jsFiles.filter(file => !file.includes(`${path.sep}legacy${path.sep}`)).length} JavaScript files.`);

async function walk(directory) {
  const entries = await fs.readdir(directory, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const target = path.join(directory, entry.name);
    if (entry.isDirectory()) files.push(...await walk(target));
    else files.push(target);
  }
  return files;
}
