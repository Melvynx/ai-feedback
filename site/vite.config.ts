import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { cloudflare } from "@cloudflare/vite-plugin";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { codeToHtml } from "shiki";
import { defineConfig, type Plugin } from "vite";

/** `import code from "./file.ts?code"` gives the source and its highlighted HTML, built once. */
function codePlugin(): Plugin {
  return {
    name: "code",
    enforce: "pre",
    async load(id) {
      if (!id.endsWith("?code")) return;
      const file = id.slice(0, -5);
      this.addWatchFile(file);
      const raw = (await readFile(file, "utf8")).trim();
      const lang = { tsx: "tsx", sh: "bash" }[file.split(".").at(-1) ?? ""] ?? "ts";
      const html = await codeToHtml(raw, { lang, theme: "vesper", colorReplacements: { "#8b8b8b94": "#a1a1aa" } });
      return `export default ${JSON.stringify({ raw, html })}`;
    },
  };
}

const page = (path: string) => fileURLToPath(new URL(path, import.meta.url));

export default defineConfig(({ command, isSsrBuild }) => ({
  plugins: [
    codePlugin(),
    react({ exclude: /\?code$/ }),
    tailwindcss(),
    // Static site: the plugin only writes the deploy output, never needed for the prerender bundle.
    command === "build" && !isSsrBuild
      ? cloudflare({ experimental: { newConfig: { cfBuildOutput: true } } })
      : null,
  ],
  resolve: { dedupe: ["react", "react-dom", "motion"] },
  ssr: { noExternal: true },
  build: isSsrBuild
    ? {}
    : { rolldownOptions: { input: { en: page("index.html"), fr: page("fr/index.html") } } },
}));
