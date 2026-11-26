import express from "express";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { errorHandler } from "./error-handler.js";
import { requireTrustedOrigin } from "./trusted-origin.js";

const app = express();
app.use(requireTrustedOrigin(["https://app.example"]));
app.all("/thing", (_req, res) => void res.json({ ok: true }));
app.use(errorHandler);

describe("requireTrustedOrigin", () => {
  it("lets the web app change data", async () => {
    const res = await request(app).post("/thing").set("Origin", "https://app.example");
    expect(res.status).toBe(200);
  });

  it.each(["POST", "PUT", "PATCH", "DELETE"] as const)(
    "blocks %s from another website",
    async (method) => {
      const res = await request(app)
        [method.toLowerCase() as "post"]("/thing")
        .set("Origin", "https://evil.example");
      expect(res.status).toBe(403);
      expect(res.body.error).toMatch(/Cross-site/);
    },
  );

  it("does not stop other websites from reading with GET", async () => {
    const res = await request(app).get("/thing").set("Origin", "https://evil.example");
    expect(res.status).toBe(200);
  });

  it("allows requests that carry no origin, such as scripts", async () => {
    expect((await request(app).post("/thing")).status).toBe(200);
  });

  it("does not treat a lookalike origin as trusted", async () => {
    const res = await request(app)
      .post("/thing")
      .set("Origin", "https://app.example.evil.test");
    expect(res.status).toBe(403);
  });
});
