import { defineConfig } from "cf/config";

// The custom domain is already attached in Cloudflare. CI only publishes assets.
export default defineConfig({
  worker: {
    name: "voice-connect",
    compatibilityDate: "2026-12-26",
    workersDev: false,
    previewUrls: false,
    observability: { enabled: true, traces: { enabled: true } },
  },
});
