import { defineConfig, devices } from '@playwright/test'

// Runs the app and the server against e2e-local/mock.ts. Every variable that
// .env could supply is set here, so nothing can reach a real project.
// SLOT gives parallel runs their own ports and their own database.
const SLOT = Number(process.env.SLOT ?? 0)
const MOCK = 54330 + SLOT
const API = 3901 + SLOT
const WEB = 5199 + SLOT
const env = {
  MOCK_PORT: String(MOCK),
  SERVER_PORT: String(API),
  VITE_SUPABASE_URL: `http://localhost:${MOCK}`,
  VITE_SUPABASE_ANON_KEY: 'test-anon-key',
  SUPABASE_SERVICE_ROLE_KEY: 'test-service-key',
  VITE_API_URL: `http://localhost:${API}/api`,
  VITE_APP_URL: `http://localhost:${WEB}`,
  VITE_SENTRY_DSN: '',
  SENTRY_DSN: '',
  ANTHROPIC_API_KEY: 'test',
  ANTHROPIC_BASE_URL: `http://localhost:${MOCK}`,
  OPENAI_API_KEY: 'test',
  OPENAI_BASE_URL: `http://localhost:${MOCK}/v1`,
  INWORLD_API_KEY: '',
  ADMIN_USER_ID: '',
}

export default defineConfig({
  testDir: './e2e-local',
  // One in-memory database, so one test at a time.
  workers: 1,
  reporter: 'list',
  outputDir: `test-results/local-${SLOT}`,
  timeout: 20_000,
  use: { baseURL: `http://localhost:${WEB}`, locale: 'sv-SE', screenshot: 'only-on-failure', actionTimeout: 5_000 },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'], locale: 'sv-SE' } }],
  webServer: [
    { command: 'npx tsx e2e-local/mock.ts', url: `http://localhost:${MOCK}/health`, env, reuseExistingServer: false },
    { command: 'npx tsx server/index.ts', url: `http://localhost:${API}/api/health`, env, reuseExistingServer: false },
    { command: `npx vite --port ${WEB} --strictPort`, url: `http://localhost:${WEB}`, env, reuseExistingServer: false },
  ],
})
