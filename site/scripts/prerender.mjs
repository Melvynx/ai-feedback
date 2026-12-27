// Puts the rendered HTML in both pages and publishes the README as llms.txt for coding agents.
import { copyFile, readFile, writeFile } from "node:fs/promises";
import { render } from "../.ssr/entry-server.js";

const out = ".cloudflare/output/v0/workers/default/assets";

for (const [lang, file] of [["en", `${out}/index.html`], ["fr", `${out}/fr/index.html`]]) {
  const html = await readFile(file, "utf8");
  if (!html.includes("<!--app-->")) throw new Error(`No slot in ${file}`);
  await writeFile(file, html.replace("<!--app-->", () => render(lang)));
}
await copyFile("../README.md", `${out}/llms.txt`);
