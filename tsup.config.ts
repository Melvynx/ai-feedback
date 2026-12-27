import { defineConfig } from "tsup";

export default defineConfig({
  entry: {
    index: "src/index.ts",
    "convex/client": "src/adapters/convex/client.ts",
    "convex/server": "src/adapters/convex/server.ts",
  },
  format: ["esm"],
  dts: true,
  clean: true,
  target: "es2022",
  external: ["react", "react-dom", "motion", "convex"],
});
