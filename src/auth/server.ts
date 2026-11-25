import { betterAuth } from "better-auth";
import { mongodbAdapter } from "better-auth/adapters/mongodb";
import { getEnv } from "../config/env.js";
import { siteConfig } from "../config/site.js";
import { getDb } from "../db/mongo-client.js";

const env = getEnv();
const isProduction = env.NODE_ENV === "production";

export const auth = betterAuth({
  appName: siteConfig.name,
  baseURL: env.BETTER_AUTH_URL,
  secret: env.BETTER_AUTH_SECRET,
  database: mongodbAdapter(getDb()),
  // Only the web app may make credentialed requests (this is also Better Auth's CSRF check).
  trustedOrigins: [env.CLIENT_URL.replace(/\/$/, "")],

  emailAndPassword: {
    enabled: true,
    minPasswordLength: 8,
    maxPasswordLength: 128,
    autoSignIn: true,
  },

  user: {
    additionalFields: {
      // "patient" (default), "doctor" or "admin". input:false means nobody can choose
      // their own role when signing up. Admins change roles with scripts/set-role.mjs.
      role: { type: "string", required: false, defaultValue: "patient", input: false },
    },
  },

  session: {
    expiresIn: 60 * 60 * 24 * 7,
    updateAge: 60 * 60 * 24,
  },

  advanced: {
    useSecureCookies: isProduction,
    cookiePrefix: "lumora",
    defaultCookieAttributes: { httpOnly: true, sameSite: "lax" },
  },

  // Counters live in the database so limits still hold when the API runs as several
  // short-lived serverless instances. Tests have no database, so they count in memory.
  rateLimit: {
    enabled: true,
    storage: env.NODE_ENV === "test" ? "memory" : "database",
    window: 60,
    max: 60,
    customRules: {
      // Pages check the session on every load, and those calls come from the web app's
      // server, so counting them per address would throttle everyone together.
      "/get-session": false,
      "/sign-in/email": { window: 60, max: 5 },
      "/sign-up/email": { window: 60, max: 5 },
    },
  },
});

export type Session = typeof auth.$Infer.Session;
