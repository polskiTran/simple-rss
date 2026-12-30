import { defineConfig, devices } from '@playwright/test'

export default defineConfig({
  testDir: './tests/browser',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  reporter: process.env.CI ? 'github' : 'list',
  use: {
    ...devices['Desktop Chrome'],
    trace: 'retain-on-failure',
    // CONSTRAINT: claiming an installation takes its timezone from the browser, and CI already runs in UTC.
    timezoneId: 'UTC',
  },
})
