import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getSession: vi.fn(),
  getProviderForUser: vi.fn(),
  listProviderBookings: vi.fn(),
  getEditorAvailability: vi.fn(),
  saveAvailability: vi.fn(),
  changeBookingStatus: vi.fn(),
  notifyBookingConfirmed: vi.fn().mockResolvedValue({ sent: true }),
  notifyBookingCancelled: vi.fn().mockResolvedValue({ sent: true }),
}));

vi.mock("../auth/server.js", () => ({
  auth: { api: { getSession: mocks.getSession }, handler: vi.fn() },
}));
vi.mock("../booking/provider-service.js", () => ({
  getProviderForUser: mocks.getProviderForUser,
  listProviderBookings: mocks.listProviderBookings,
  getEditorAvailability: mocks.getEditorAvailability,
  saveAvailability: mocks.saveAvailability,
  changeBookingStatus: mocks.changeBookingStatus,
}));
vi.mock("../email/notify.js", () => ({
  notifyBookingConfirmed: mocks.notifyBookingConfirmed,
  notifyBookingCancelled: mocks.notifyBookingCancelled,
}));

const { buildTestApp, session } = await import("../test/app.js");
const app = buildTestApp();
const provider = {
  _id: "p1",
  slug: "amelia-hart",
  name: "Dr. Hart",
  timezone: "America/Los_Angeles",
};
const id = "65f1c0a2b3d4e5f607182930";

const hours = {
  weekly: [{ dayOfWeek: 1, start: "09:00", end: "17:00" }],
  slotMinutes: 30,
  bufferMinutes: 0,
  timeOff: [],
};

beforeEach(() => {
  vi.clearAllMocks();
  mocks.getSession.mockResolvedValue(session("doctor"));
  mocks.getProviderForUser.mockResolvedValue(provider);
});

describe("GET /api/provider/dashboard", () => {
  it("is hidden from patients and admins", async () => {
    for (const role of ["patient", "admin"]) {
      mocks.getSession.mockResolvedValue(session(role));
      expect((await request(app).get("/api/provider/dashboard")).status).toBe(404);
    }
  });

  it("tells an unlinked doctor there is no profile yet", async () => {
    mocks.getProviderForUser.mockResolvedValue(null);
    const res = await request(app).get("/api/provider/dashboard");
    expect(res.body).toEqual({ provider: null });
  });

  it("returns the profile, bookings and editable hours", async () => {
    mocks.listProviderBookings.mockResolvedValue([{ id: "b1" }]);
    mocks.getEditorAvailability.mockResolvedValue(hours);
    const res = await request(app).get("/api/provider/dashboard");
    expect(res.body.provider).toEqual({
      slug: "amelia-hart",
      name: "Dr. Hart",
      timezone: "America/Los_Angeles",
    });
    expect(res.body.bookings).toEqual([{ id: "b1" }]);
    expect(res.body.availability).toEqual(hours);
  });
});

describe("PUT /api/provider/availability", () => {
  it("is hidden from patients", async () => {
    mocks.getSession.mockResolvedValue(session("patient"));
    expect(
      (await request(app).put("/api/provider/availability").send(hours)).status,
    ).toBe(404);
  });

  it("refuses a doctor without a linked profile", async () => {
    mocks.getProviderForUser.mockResolvedValue(null);
    expect(
      (await request(app).put("/api/provider/availability").send(hours)).status,
    ).toBe(403);
  });

  it("rejects a malformed body", async () => {
    const res = await request(app)
      .put("/api/provider/availability")
      .send({ weekly: "all" });
    expect(res.status).toBe(422);
  });

  it("rejects overlapping windows", async () => {
    const res = await request(app)
      .put("/api/provider/availability")
      .send({
        ...hours,
        weekly: [
          { dayOfWeek: 1, start: "09:00", end: "12:00" },
          { dayOfWeek: 1, start: "11:00", end: "15:00" },
        ],
      });
    expect(res.status).toBe(422);
    expect(mocks.saveAvailability).not.toHaveBeenCalled();
  });

  it("saves valid hours for the signed-in doctor", async () => {
    const res = await request(app).put("/api/provider/availability").send(hours);
    expect(res.body).toEqual({ ok: true });
    expect(mocks.saveAvailability).toHaveBeenCalledWith(
      expect.objectContaining({ provider }),
    );
  });
});

describe("PATCH /api/provider/bookings/:id", () => {
  const url = `/api/provider/bookings/${id}`;

  it("refuses a doctor without a linked profile", async () => {
    mocks.getProviderForUser.mockResolvedValue(null);
    expect((await request(app).patch(url).send({ action: "confirm" })).status).toBe(403);
  });

  it("rejects unknown actions and bad ids", async () => {
    expect((await request(app).patch(url).send({ action: "refund" })).status).toBe(422);
    expect(
      (
        await request(app)
          .patch("/api/provider/bookings/nope")
          .send({ action: "confirm" })
      ).status,
    ).toBe(404);
  });

  it.each([
    ["not-found", 404],
    ["invalid", 409],
    ["too-early", 409],
  ])("maps the %s result to %i", async (reason, status) => {
    mocks.changeBookingStatus.mockResolvedValue({ ok: false, reason });
    expect((await request(app).patch(url).send({ action: "complete" })).status).toBe(
      status,
    );
  });

  it("scopes a doctor to their own bookings and emails the patient on confirm", async () => {
    mocks.changeBookingStatus.mockResolvedValue({
      ok: true,
      status: "confirmed",
      booking: {},
    });
    const res = await request(app).patch(url).send({ action: "confirm" });
    expect(res.body).toEqual({ ok: true, status: "confirmed" });
    expect(mocks.changeBookingStatus).toHaveBeenCalledWith(
      expect.objectContaining({ providerId: "p1", action: "confirm" }),
    );
    await vi.waitFor(() => expect(mocks.notifyBookingConfirmed).toHaveBeenCalledTimes(1));
  });

  it("lets an admin act on any doctor's booking", async () => {
    mocks.getSession.mockResolvedValue(session("admin"));
    mocks.changeBookingStatus.mockResolvedValue({
      ok: true,
      status: "cancelled",
      booking: {},
    });
    await request(app).patch(url).send({ action: "cancel" });
    expect(mocks.changeBookingStatus).toHaveBeenCalledWith(
      expect.objectContaining({ providerId: null }),
    );
    await vi.waitFor(() =>
      expect(mocks.notifyBookingCancelled).toHaveBeenCalledWith(
        expect.anything(),
        "clinic",
      ),
    );
  });
});
