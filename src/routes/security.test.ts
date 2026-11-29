import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getSession: vi.fn(),
  createBookingForPatient: vi.fn(),
  linkDoctorAccount: vi.fn(),
  setProviderActive: vi.fn(),
  cancelBooking: vi.fn(),
}));

vi.mock("../auth/server.js", () => ({
  auth: { api: { getSession: mocks.getSession }, handler: vi.fn() },
}));
vi.mock("../booking/service.js", () => ({
  createBookingForPatient: mocks.createBookingForPatient,
  cancelBooking: mocks.cancelBooking,
  listBookings: vi.fn(),
  rescheduleBooking: vi.fn(),
}));
vi.mock("../admin/service.js", () => ({
  linkDoctorAccount: mocks.linkDoctorAccount,
  setProviderActive: mocks.setProviderActive,
  getAdminOverview: vi.fn(),
}));

const { buildTestApp, session } = await import("../test/app.js");
const app = buildTestApp();

beforeEach(() => {
  vi.clearAllMocks();
  mocks.getSession.mockResolvedValue(session("admin"));
});

// Objects such as {"$ne": null} must never reach a database query as a "value".
describe("operator injection", () => {
  it("rejects an object where a doctor slug is expected", async () => {
    const res = await request(app)
      .post("/api/bookings")
      .send({
        doctorSlug: { $ne: null },
        start: "2026-12-01T17:00:00.000Z",
        visitType: "in-person",
        reason: "Checkup",
      });
    expect(res.status).toBe(422);
    expect(mocks.createBookingForPatient).not.toHaveBeenCalled();
  });

  it("rejects an object where an email is expected", async () => {
    const res = await request(app)
      .post("/api/admin/doctors/amelia-hart")
      .send({ email: { $gt: "" } });
    expect(res.status).toBe(422);
    expect(mocks.linkDoctorAccount).not.toHaveBeenCalled();
  });

  it("rejects an object where a switch is expected", async () => {
    const res = await request(app)
      .patch("/api/admin/doctors/amelia-hart")
      .send({ active: { $ne: false } });
    expect(res.status).toBe(422);
    expect(mocks.setProviderActive).not.toHaveBeenCalled();
  });

  it("rejects a booking id that is not a plain object id", async () => {
    const res = await request(app)
      .patch("/api/bookings/%7B%22%24ne%22%3Anull%7D")
      .send({ action: "cancel" });
    expect(res.status).toBe(404);
    expect(mocks.cancelBooking).not.toHaveBeenCalled();
  });
});

describe("response hygiene", () => {
  it("never reveals the framework or stack traces", async () => {
    mocks.createBookingForPatient.mockRejectedValue(
      new Error("secret at /srv/app/db.ts:12"),
    );
    const res = await request(app).post("/api/bookings").send({
      doctorSlug: "amelia-hart",
      start: "2026-12-01T17:00:00.000Z",
      visitType: "in-person",
      reason: "Checkup",
    });
    expect(res.headers["x-powered-by"]).toBeUndefined();
    expect(JSON.stringify(res.body)).not.toMatch(/secret|\/srv|\.ts/);
  });

  it("sets the main security headers on api answers", async () => {
    const res = await request(app).get("/api/health");
    expect(res.headers["x-content-type-options"]).toBe("nosniff");
    expect(res.headers["strict-transport-security"]).toBeDefined();
    expect(res.headers["x-frame-options"]).toBeDefined();
    expect(res.headers["referrer-policy"]).toBeDefined();
    expect(res.headers["cache-control"]).toBe("no-store");
  });
});
