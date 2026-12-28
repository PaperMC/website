import { bindings, defineConfig, triggers } from "cf/config";

/**
 * Secret-like files were detected but not read or migrated: .dev.vars.example. Only `secrets.required` entries are migrated.
 * @see https://developers.cloudflare.com/workers/configuration/secrets/
 */

export default defineConfig({
  worker: {
    name: "papermc-website",
    compatibilityDate: "2026-09-23",
    compatibilityFlags: ["nodejs_compat", "disable_nodejs_process_v2"],
    entrypoint: "./src/worker.ts",
    previewUrls: true,
    observability: {
      enabled: true,
    },
    triggers: [
      triggers.scheduled({
        schedule: "*/10 * * * *",
      }),
      triggers.scheduled({
        schedule: "0 * * * *",
      }),
    ],
    env: {
      FILL_WEBHOOK_SECRET: bindings.secret(),
      WEBSITE_CACHE: bindings.kv({
        id: "99e81ab8e2c74620b115ca861ebae59a",
      }),
      ASSETS: bindings.assets(),
    },
  },
});
