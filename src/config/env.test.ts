import { describe, expect, it } from "vitest";
import { parseEnv } from "./env.js";

const valid = {
  CLIENT_URL: "http://localhost:3000",
  MONGODB_URI: "mongodb://localhost:27017/lumora",
  BETTER_AUTH_SECRET: "x".repeat(32),
  BETTER_AUTH_URL: "http://localhost:4000",
};

describe("parseEnv", () => {
  it("accepts a complete configuration and fills defaults", () => {
    expect(parseEnv(valid)).toEqual({
      ...valid,
      NODE_ENV: "development",
      PORT: 4000,
      EMAIL_FROM: "Lumora Health <onboarding@resend.dev>",
    });
  });

  it("explains every missing value", () => {
    const run = () => parseEnv({});
    expect(run).toThrowError(/CLIENT_URL/);
    expect(run).toThrowError(/MONGODB_URI/);
    expect(run).toThrowError(/BETTER_AUTH_SECRET/);
    expect(run).toThrowError(/BETTER_AUTH_URL/);
  });

  it("rejects a short secret", () => {
    expect(() => parseEnv({ ...valid, BETTER_AUTH_SECRET: "short" })).toThrowError(
      /32 characters/,
    );
  });

  it("rejects a client url that is not a url", () => {
    expect(() => parseEnv({ ...valid, CLIENT_URL: "localhost" })).toThrowError(
      /full URL/,
    );
  });

  it("requires the cron secret to be long enough when set", () => {
    expect(() => parseEnv({ ...valid, CRON_SECRET: "short" })).toThrowError(
      /CRON_SECRET/,
    );
    expect(parseEnv({ ...valid, CRON_SECRET: "c".repeat(16) }).CRON_SECRET).toBeDefined();
  });

  it("coerces the port from a string", () => {
    expect(parseEnv({ ...valid, PORT: "8080" }).PORT).toBe(8080);
  });
});
