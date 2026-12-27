// tsup drops "use client"; the React entry needs it for Next.js App Router.
import { readFileSync, writeFileSync } from "node:fs";
const file = new URL("../dist/index.js", import.meta.url);
const code = readFileSync(file, "utf8");
if (!code.startsWith('"use client"')) writeFileSync(file, `"use client";\n${code}`);
