import { join } from "node:path";
import { defineConfig } from "@playwright/test";

// Preview run (CI, repository_dispatch): PREVIEW_URL is set, so no local server or fake LLM.
const previewUrl = process.env.PREVIEW_URL;
const bypass = process.env.VERCEL_AUTOMATION_BYPASS_SECRET;

export default defineConfig({
  testDir: "e2e",
  globalSetup: previewUrl ? undefined : "./e2e/global-setup.ts",
  webServer: previewUrl
    ? undefined
    : {
        command: "pnpm start",
        url: "http://localhost:3000",
        // Server cũ không có env của fake LLM.
        reuseExistingServer: false,
        env: {
          LLM_BASE_URL: "http://127.0.0.1:8089",
          LLM_API_KEY: "test",
          ALLOW_LOCAL_LLM: "1",
          WEB_DIGEST_DIR: join(process.cwd(), "e2e", "fixtures", "web-digests"),
          LIVE_PASSCODE: "test-passcode-e2e",
          UPSTASH_REDIS_REST_URL: "http://127.0.0.1:8090",
          UPSTASH_REDIS_REST_TOKEN: "test",
        },
      },
  use: { baseURL: "http://localhost:3000" },
  projects: [
    { name: "local", testIgnore: /\.preview\.spec\.ts$/ },
    {
      name: "preview",
      testMatch: /\.preview\.spec\.ts$/,
      use: {
        baseURL: previewUrl,
        extraHTTPHeaders: bypass
          ? { "x-vercel-protection-bypass": bypass, "x-vercel-set-bypass-cookie": "true" }
          : {},
      },
    },
  ],
});
