import { defineConfig, devices } from "playwright/test";

const baseURL = "http://localhost:3137";

export default defineConfig({
  testDir: "./e2e",
  use: {
    baseURL,
    ...devices["Desktop Chrome"],
    trace: "retain-on-failure",
    video: process.env.FISIONOVA_RECORD === "1" ? "on" : "off",
  },
  webServer: {
    command: "pnpm run start --port 3137",
    url: baseURL,
    timeout: 30000,
    env: {
      PUBLIC_BOOKING_MODE: "demo",
      DEMO_SUPABASE_URL: "",
      DEMO_SUPABASE_SERVICE_ROLE_KEY: "",
      NEXT_PUBLIC_SUPABASE_URL: "",
      SUPABASE_SERVICE_ROLE_KEY: "",
      RESEND_API_KEY: "",
      GEMINI_API_KEY: "",
      OPENROUTER_API_KEY: "",
    },
  },
});
