import express from "express";
import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";

const getSession = vi.fn();
const getProviderForUser = vi.fn();

vi.mock("../auth/server.js", () => ({ auth: { api: { getSession } } }));
vi.mock("../booking/provider-service.js", () => ({ getProviderForUser }));

const { requireAuth, requireAdmin, requireStaff, loadProvider } =
  await import("./auth.js");
const { errorHandler } = await import("./error-handler.js");

function buildApp() {
  const app = express();
  app.get("/me", requireAuth, (req, res) => void res.json(req.auth));
  app.get(
    "/staff",
    ...requireStaff,
    loadProvider,
    (req, res) => void res.json({ role: req.auth?.role, provider: req.provider }),
  );
  app.get("/admin", ...requireAdmin, (_req, res) => void res.json({ ok: true }));
  app.use(errorHandler);
  return app;
}

const session = (role?: string) => ({
  user: { id: "u1", name: "Sam", email: "sam@example.com", role },
});

beforeEach(() => {
  getSession.mockReset();
  getProviderForUser.mockReset();
});

describe("requireAuth", () => {
  it("answers 401 without a session", async () => {
    getSession.mockResolvedValue(null);
    const res = await request(buildApp()).get("/me");
    expect(res.status).toBe(401);
  });

  it("exposes the caller and treats an unknown role as patient", async () => {
    getSession.mockResolvedValue(session("superuser"));
    const res = await request(buildApp()).get("/me");
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ userId: "u1", role: "patient" });
  });
});

describe("role guards", () => {
  it("hides staff routes from patients with a 404", async () => {
    getSession.mockResolvedValue(session("patient"));
    const res = await request(buildApp()).get("/staff");
    expect(res.status).toBe(404);
  });

  it("hides admin routes from doctors with a 404", async () => {
    getSession.mockResolvedValue(session("doctor"));
    const res = await request(buildApp()).get("/admin");
    expect(res.status).toBe(404);
  });

  it("still asks signed-out callers to sign in", async () => {
    getSession.mockResolvedValue(null);
    const res = await request(buildApp()).get("/admin");
    expect(res.status).toBe(401);
  });

  it("lets admins through", async () => {
    getSession.mockResolvedValue(session("admin"));
    const res = await request(buildApp()).get("/admin");
    expect(res.status).toBe(200);
  });
});

describe("loadProvider", () => {
  it("loads the linked profile for doctors", async () => {
    getSession.mockResolvedValue(session("doctor"));
    getProviderForUser.mockResolvedValue({ slug: "amelia-hart" });
    const res = await request(buildApp()).get("/staff");
    expect(res.body).toEqual({ role: "doctor", provider: { slug: "amelia-hart" } });
    expect(getProviderForUser).toHaveBeenCalledWith("u1");
  });

  it("does not look anything up for admins", async () => {
    getSession.mockResolvedValue(session("admin"));
    const res = await request(buildApp()).get("/staff");
    expect(res.body.provider).toBeNull();
    expect(getProviderForUser).not.toHaveBeenCalled();
  });
});
