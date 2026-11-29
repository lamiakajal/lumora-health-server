import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getSession: vi.fn(),
  getAdminOverview: vi.fn(),
  setProviderActive: vi.fn(),
  linkDoctorAccount: vi.fn(),
}));

vi.mock("../auth/server.js", () => ({
  auth: { api: { getSession: mocks.getSession }, handler: vi.fn() },
}));
vi.mock("../admin/service.js", () => ({
  getAdminOverview: mocks.getAdminOverview,
  setProviderActive: mocks.setProviderActive,
  linkDoctorAccount: mocks.linkDoctorAccount,
}));

const { buildTestApp, session } = await import("../test/app.js");
const app = buildTestApp();

beforeEach(() => {
  vi.clearAllMocks();
  mocks.getSession.mockResolvedValue(session("admin"));
});

describe("admin access", () => {
  it("asks signed-out callers to sign in", async () => {
    mocks.getSession.mockResolvedValue(null);
    expect((await request(app).get("/api/admin/overview")).status).toBe(401);
  });

  it.each(["patient", "doctor"])("hides the admin api from a %s", async (role) => {
    mocks.getSession.mockResolvedValue(session(role));
    expect((await request(app).get("/api/admin/overview")).status).toBe(404);
    expect(
      (await request(app).patch("/api/admin/doctors/amelia-hart").send({ active: false }))
        .status,
    ).toBe(404);
    expect(mocks.getAdminOverview).not.toHaveBeenCalled();
    expect(mocks.setProviderActive).not.toHaveBeenCalled();
  });
});

describe("admin endpoints", () => {
  it("returns the overview", async () => {
    mocks.getAdminOverview.mockResolvedValue({ totals: {} });
    const res = await request(app).get("/api/admin/overview");
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ totals: {} });
  });

  it("switches a doctor on or off", async () => {
    mocks.setProviderActive.mockResolvedValue({ ok: true });
    const res = await request(app)
      .patch("/api/admin/doctors/amelia-hart")
      .send({ active: false });
    expect(res.body).toEqual({ ok: true });
    expect(mocks.setProviderActive).toHaveBeenCalledWith("amelia-hart", false);
  });

  it("rejects a body that is not a boolean switch", async () => {
    const res = await request(app)
      .patch("/api/admin/doctors/amelia-hart")
      .send({ active: "yes" });
    expect(res.status).toBe(422);
  });

  it("answers 404 for an unknown doctor", async () => {
    mocks.setProviderActive.mockResolvedValue({ ok: false, error: "Doctor not found." });
    const res = await request(app)
      .patch("/api/admin/doctors/ghost")
      .send({ active: true });
    expect(res.status).toBe(404);
    expect(res.body.error).toBe("Doctor not found.");
  });

  it("links an account to a doctor", async () => {
    mocks.linkDoctorAccount.mockResolvedValue({ ok: true });
    const res = await request(app)
      .post("/api/admin/doctors/amelia-hart")
      .send({ email: "doc@example.com" });
    expect(res.status).toBe(200);
    expect(mocks.linkDoctorAccount).toHaveBeenCalledWith(
      "amelia-hart",
      "doc@example.com",
    );
  });

  it("rejects an invalid email", async () => {
    const res = await request(app)
      .post("/api/admin/doctors/amelia-hart")
      .send({ email: "not-an-email" });
    expect(res.status).toBe(422);
  });

  it("answers 409 when the account already belongs to another doctor", async () => {
    mocks.linkDoctorAccount.mockRejectedValue(new Error("E11000 duplicate key"));
    const res = await request(app)
      .post("/api/admin/doctors/amelia-hart")
      .send({ email: "doc@example.com" });
    expect(res.status).toBe(409);
    expect(JSON.stringify(res.body)).not.toContain("E11000");
  });
});
