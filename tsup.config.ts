import { defineConfig } from "tsup";

const library = {
  index: "src/index.ts",
  agent: "src/agent/handler.ts",
  "convex/client": "src/adapters/convex/client.ts",
  "convex/server": "src/adapters/convex/server.ts",
};

export default defineConfig({
  entry: { ...library, cli: "src/cli.ts" },
  format: ["esm"],
  dts: { entry: library },
  clean: true,
  target: "es2022",
  external: ["react", "react-dom", "motion", "convex"],
});
