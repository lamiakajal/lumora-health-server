import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { doctors } from "../catalog/doctors.js";

const mocks = vi.hoisted(() => ({ getDoctorSlots: vi.fn() }));

vi.mock("../auth/server.js", () => ({
  auth: { api: { getSession: vi.fn() }, handler: vi.fn() },
}));
vi.mock("../booking/service.js", () => ({ getDoctorSlots: mocks.getDoctorSlots }));

const { buildTestApp } = await import("../test/app.js");
const app = buildTestApp();
const slug = doctors[0]!.slug;

beforeEach(() => {
  vi.clearAllMocks();
  mocks.getDoctorSlots.mockResolvedValue({
    config: { timezone: "America/Los_Angeles" },
    days: [
      { date: "2026-12-01", slots: [{ start: new Date("2026-12-01T17:00:00.000Z") }] },
    ],
  });
});

describe("GET /api/availability", () => {
  it("is public", async () => {
    const res = await request(app).get(`/api/availability?doctor=${slug}`);
    expect(res.status).toBe(200);
    expect(res.body.days[0]).toEqual({
      date: "2026-12-01",
      slots: ["2026-12-01T17:00:00.000Z"],
    });
    expect(res.body.timezone).toBe("America/Los_Angeles");
  });

  it("answers 404 for an unknown or missing doctor", async () => {
    expect((await request(app).get("/api/availability?doctor=ghost")).status).toBe(404);
    expect((await request(app).get("/api/availability")).status).toBe(404);
  });

  it("keeps the number of days within a sensible range", async () => {
    await request(app).get(`/api/availability?doctor=${slug}&days=9999`);
    await request(app).get(`/api/availability?doctor=${slug}&days=abc`);
    const asked = mocks.getDoctorSlots.mock.calls.map((call) => call[1] as number);
    expect(asked[0]).toBeLessThanOrEqual(60);
    expect(asked[1]).toBe(14);
  });
});
