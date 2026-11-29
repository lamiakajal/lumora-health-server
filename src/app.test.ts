import request from "supertest";
import { describe, expect, it } from "vitest";
import { createApp } from "./app.js";
import { parseEnv } from "./config/env.js";

const app = createApp(
  parseEnv({
    NODE_ENV: "test",
    CLIENT_URL: "http://localhost:3000",
    MONGODB_URI: "mongodb://localhost:27017/lumora",
    BETTER_AUTH_SECRET: "x".repeat(32),
    BETTER_AUTH_URL: "http://localhost:4000",
  }),
);

describe("api shell", () => {
  it("reports health", async () => {
    const res = await request(app).get("/api/health");
    expect(res.status).toBe(200);
    expect(res.body.status).toBe("ok");
  });

  it("sets security headers and hides the framework", async () => {
    const res = await request(app).get("/api/health");
    expect(res.headers["x-powered-by"]).toBeUndefined();
    expect(res.headers["x-content-type-options"]).toBe("nosniff");
  });

  it("only allows the configured web origin", async () => {
    const res = await request(app)
      .get("/api/health")
      .set("Origin", "http://localhost:3000");
    expect(res.headers["access-control-allow-origin"]).toBe("http://localhost:3000");
    const other = await request(app)
      .get("/api/health")
      .set("Origin", "https://evil.example");
    expect(other.headers["access-control-allow-origin"]).toBeUndefined();
  });

  it("blocks data changes that come from another website", async () => {
    const res = await request(app)
      .post("/api/bookings")
      .set("Origin", "https://evil.example");
    expect(res.status).toBe(403);
  });

  it("serves the auth endpoints", async () => {
    const res = await request(app).get("/api/auth/ok");
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ ok: true });
  });

  it("answers unknown routes with a json 404", async () => {
    const res = await request(app).get("/api/nope");
    expect(res.status).toBe(404);
    expect(res.body.error).toMatch(/No route/);
  });

  it("answers 413 for a body over the size limit", async () => {
    const res = await request(app)
      .post("/api/bookings")
      .set("Content-Type", "application/json")
      .send(JSON.stringify({ reason: "x".repeat(200_000) }));
    expect(res.status).toBe(413);
    expect(res.body.error).toBe("Request body is too large");
  });

  it("rejects malformed json without leaking internals", async () => {
    const res = await request(app)
      .post("/api/health")
      .set("Content-Type", "application/json")
      .send("{bad");
    expect(res.status).toBe(400);
    expect(res.body.error).toBe("Malformed request body");
  });
});
