import { z } from "zod";

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  CLIENT_URL: z
    .string()
    .url("Must be the full URL of the web app, such as http://localhost:3000"),
  MONGODB_URI: z
    .string()
    .min(
      1,
      "Add your MongoDB connection string (include the database name, e.g. /lumora).",
    ),
  BETTER_AUTH_SECRET: z
    .string()
    .min(
      32,
      "Must be at least 32 characters. Generate one with: node -e \"console.log(require('crypto').randomBytes(32).toString('base64'))\"",
    ),
  BETTER_AUTH_URL: z.string().url("Must be a full URL such as http://localhost:4000"),
  // Without a Resend key the API still works and emails are only written to the log.
  RESEND_API_KEY: z.string().optional(),
  // Shared secret the scheduler sends to the reminder endpoint. Without it the endpoint stays shut.
  CRON_SECRET: z.string().min(16).optional(),
  EMAIL_FROM: z.string().default("Lumora Health <onboarding@resend.dev>"),
});

export type Env = z.infer<typeof envSchema>;

/** Validates a set of variables and explains exactly what is wrong. */
export function parseEnv(source: Record<string, string | undefined>): Env {
  const result = envSchema.safeParse(source);
  if (!result.success) {
    const problems = result.error.issues
      .map((issue) => `  - ${issue.path.join(".")}: ${issue.message}`)
      .join("\n");
    throw new Error(`Invalid environment variables:\n${problems}`);
  }
  return result.data;
}

let cached: Env | undefined;

export function getEnv(): Env {
  cached ??= parseEnv(process.env);
  return cached;
}
