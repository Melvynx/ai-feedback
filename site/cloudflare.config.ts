import { defineConfig } from "cf/config";

export default defineConfig({
  worker: {
    name: "ai-feedback-melvynx-dev",
    compatibilityDate: "2026-11-01",
    domains: ["ai-feedback.melvynx.dev"],
  },
});
