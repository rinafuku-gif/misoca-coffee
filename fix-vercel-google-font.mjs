import assert from "node:assert/strict";
import { readFile,writeFile } from "node:fs/promises";
const pkg=JSON.parse(await readFile("node_modules/next/package.json","utf8"));
assert.equal(pkg.version,"16.2.3");
const file="node_modules/next/dist/compiled/@next/font/dist/google/loader.js";
const contents=await readFile(file,"utf8");
const original="exec(googleFontFileUrl)[1]";
const corrected="exec(new URL(googleFontFileUrl).pathname)[1]";
if (!contents.includes(corrected)) {
  assert.equal(contents.split(original).length,2);
  await writeFile(file,contents.replace(original,corrected));
}
