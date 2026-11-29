import { createApp } from "../app.js";
import { parseEnv } from "../config/env.js";

/** The real app wired with fake configuration, for route tests that mock services. */
export function buildTestApp() {
  return createApp(
    parseEnv({
      NODE_ENV: "test",
      CLIENT_URL: "http://localhost:3000",
      MONGODB_URI: "mongodb://localhost:27017/lumora-test",
      BETTER_AUTH_SECRET: "x".repeat(32),
      BETTER_AUTH_URL: "http://localhost:3000",
      CRON_SECRET: "c".repeat(24),
      RESEND_API_KEY: "re_test_key",
    }),
  );
}

export const session = (role: string, overrides: Record<string, string> = {}) => ({
  user: {
    id: "u1",
    name: "Sam Rivera",
    email: "sam@example.com",
    role,
    ...overrides,
  },
});
