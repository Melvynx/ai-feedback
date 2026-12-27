// Builds dist/styles.css: Tailwind utilities used by the toolbar, scoped under
// [data-ai-feedback] and moved out of cascade layers, so they work in any app
// (with or without Tailwind) and win over the host page's global styles.
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import postcss from "postcss";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const raw = join(root, "dist", "styles.raw.css");
const out = join(root, "dist", "styles.css");
const SCOPE = "[data-ai-feedback]";

mkdirSync(join(root, "dist"), { recursive: true });
execFileSync(
  join(root, "node_modules", ".bin", "tailwindcss"),
  ["-i", join(root, "styles", "source.css"), "-o", raw, "--minify"],
  { stdio: "inherit" },
);

/** Splits a selector list on its top-level commas, skipping escaped ones (`w-[min(1px\\,2px)]`) and those inside parentheses. */
function splitSelectors(selector) {
  const parts = [];
  let depth = 0;
  let current = "";
  for (let i = 0; i < selector.length; i++) {
    const char = selector[i];
    if (char === "\\") {
      current += char + (selector[i + 1] ?? "");
      i++;
      continue;
    }
    if (char === "(") depth++;
    if (char === ")") depth--;
    if (char === "," && depth === 0) {
      parts.push(current);
      current = "";
      continue;
    }
    current += char;
  }
  parts.push(current);
  return parts;
}

const scopeSelector = (selector) =>
  splitSelectors(selector)
    .map((part) => {
      const s = part.trim();
      if (s === ":root" || s === ":host") return SCOPE;
      if (s.startsWith(":root ")) return `${SCOPE} ${s.slice(6)}`;
      return `${SCOPE} ${s}`;
    })
    .join(",");

const scope = {
  postcssPlugin: "ai-feedback-scope",
  Once(css) {
    css.walkAtRules("layer", (rule) => {
      // `@layer a, b;` statements: drop. Layer blocks: unwrap.
      if (!rule.nodes) rule.remove();
      else rule.replaceWith(rule.nodes);
    });
    css.walkRules((rule) => {
      const parent = rule.parent;
      if (parent?.type === "atrule" && /keyframes/.test(parent.name)) return;
      // Nested rules (`&:hover`) inherit the scope from their parent.
      if (rule.selector.includes("&")) return;
      if (parent?.type === "rule") return;
      rule.selector = scopeSelector(rule.selector);
    });
  },
};

const result = await postcss([scope]).process(readFileSync(raw, "utf8"), {
  from: raw,
  to: out,
});
writeFileSync(out, `/* @melvynx/ai-feedback */\n${result.css}`);
const { unlinkSync } = await import("node:fs");
unlinkSync(raw);
console.log(`styles.css: ${(result.css.length / 1024).toFixed(1)} kB`);
