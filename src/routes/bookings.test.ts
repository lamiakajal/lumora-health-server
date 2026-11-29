import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { doctors } from "../catalog/doctors.js";

const mocks = vi.hoisted(() => ({
  getSession: vi.fn(),
  createBookingForPatient: vi.fn(),
  listBookings: vi.fn(),
  cancelBooking: vi.fn(),
  rescheduleBooking: vi.fn(),
  notifyBookingRequested: vi.fn().mockResolvedValue({ sent: true }),
  notifyBookingCancelled: vi.fn().mockResolvedValue({ sent: true }),
  notifyBookingRescheduled: vi.fn().mockResolvedValue({ sent: true }),
}));

vi.mock("../auth/server.js", () => ({
  auth: { api: { getSession: mocks.getSession }, handler: vi.fn() },
}));
vi.mock("../booking/service.js", () => ({
  createBookingForPatient: mocks.createBookingForPatient,
  listBookings: mocks.listBookings,
  cancelBooking: mocks.cancelBooking,
  rescheduleBooking: mocks.rescheduleBooking,
}));
vi.mock("../email/notify.js", () => ({
  notifyBookingRequested: mocks.notifyBookingRequested,
  notifyBookingCancelled: mocks.notifyBookingCancelled,
  notifyBookingRescheduled: mocks.notifyBookingRescheduled,
}));

const { buildTestApp, session } = await import("../test/app.js");
const { SlotUnavailableError } = await import("../booking/create.js");

const app = buildTestApp();
const inPerson = doctors.find((doctor) => !doctor.telehealth)!;
const validId = "65f1c0a2b3d4e5f607182930";
const start = "2026-12-01T17:00:00.000Z";

beforeEach(() => {
  vi.clearAllMocks();
  mocks.getSession.mockResolvedValue(session("patient"));
});

describe("GET /api/bookings", () => {
  it("needs a signed-in user", async () => {
    mocks.getSession.mockResolvedValue(null);
    expect((await request(app).get("/api/bookings")).status).toBe(401);
  });

  it("lists only the caller's bookings", async () => {
    mocks.listBookings.mockResolvedValue([{ id: "b1" }]);
    const res = await request(app).get("/api/bookings");
    expect(res.body).toEqual({ bookings: [{ id: "b1" }] });
    expect(mocks.listBookings).toHaveBeenCalledWith("u1");
    expect(res.headers["cache-control"]).toBe("no-store");
  });
});

describe("POST /api/bookings", () => {
  const body = {
    doctorSlug: inPerson.slug,
    start,
    visitType: "in-person",
    reason: "Checkup",
  };

  it("needs a signed-in user", async () => {
    mocks.getSession.mockResolvedValue(null);
    expect((await request(app).post("/api/bookings").send(body)).status).toBe(401);
    expect(mocks.createBookingForPatient).not.toHaveBeenCalled();
  });

  it("answers 422 with field errors for a bad request", async () => {
    const res = await request(app)
      .post("/api/bookings")
      .send({ ...body, visitType: "phone" });
    expect(res.status).toBe(422);
    expect(res.body.fields.visitType).toBeDefined();
  });

  it("answers 404 for an unknown doctor", async () => {
    const res = await request(app)
      .post("/api/bookings")
      .send({ ...body, doctorSlug: "nobody-here" });
    expect(res.status).toBe(404);
  });

  it("refuses video visits with a doctor who does not offer them", async () => {
    const res = await request(app)
      .post("/api/bookings")
      .send({ ...body, visitType: "video" });
    expect(res.status).toBe(422);
    expect(res.body.error).toMatch(/video/);
  });

  it("answers 409 when the slot was just taken", async () => {
    mocks.createBookingForPatient.mockRejectedValue(new SlotUnavailableError());
    const res = await request(app).post("/api/bookings").send(body);
    expect(res.status).toBe(409);
  });

  it("books the slot for the caller and sends the email afterwards", async () => {
    mocks.createBookingForPatient.mockResolvedValue({
      id: "b1",
      start: new Date(start),
      end: new Date("2026-12-01T17:30:00.000Z"),
      timezone: "America/Los_Angeles",
    });
    const res = await request(app).post("/api/bookings").send(body);
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ id: "b1", timezone: "America/Los_Angeles" });
    expect(mocks.createBookingForPatient).toHaveBeenCalledWith(
      expect.objectContaining({ patientId: "u1", patientEmail: "sam@example.com" }),
    );
    await vi.waitFor(() => expect(mocks.notifyBookingRequested).toHaveBeenCalledTimes(1));
  });

  it("does not leak internals when something unexpected fails", async () => {
    mocks.createBookingForPatient.mockRejectedValue(
      new Error("mongo exploded at 10.0.0.5"),
    );
    const res = await request(app).post("/api/bookings").send(body);
    expect(res.status).toBe(500);
    expect(JSON.stringify(res.body)).not.toContain("10.0.0.5");
  });
});

describe("PATCH /api/bookings/:id", () => {
  it("rejects ids that are not object ids", async () => {
    const res = await request(app)
      .patch("/api/bookings/not-an-id")
      .send({ action: "cancel" });
    expect(res.status).toBe(404);
    expect(mocks.cancelBooking).not.toHaveBeenCalled();
  });

  it("rejects unsupported actions", async () => {
    const res = await request(app)
      .patch(`/api/bookings/${validId}`)
      .send({ action: "delete" });
    expect(res.status).toBe(422);
  });

  it("answers 404 when the booking is not the caller's", async () => {
    mocks.cancelBooking.mockResolvedValue(null);
    const res = await request(app)
      .patch(`/api/bookings/${validId}`)
      .send({ action: "cancel" });
    expect(res.status).toBe(404);
  });

  it("cancels and notifies as the patient", async () => {
    mocks.cancelBooking.mockResolvedValue({ patientEmail: "sam@example.com" });
    const res = await request(app)
      .patch(`/api/bookings/${validId}`)
      .send({ action: "cancel" });
    expect(res.body).toEqual({ ok: true });
    expect(mocks.cancelBooking).toHaveBeenCalledWith(
      expect.objectContaining({ userId: "u1", isAdmin: false }),
    );
    await vi.waitFor(() =>
      expect(mocks.notifyBookingCancelled).toHaveBeenCalledWith(
        expect.anything(),
        "patient",
      ),
    );
  });

  it("treats an admin cancelling someone else's visit as the clinic cancelling", async () => {
    mocks.getSession.mockResolvedValue(session("admin"));
    mocks.cancelBooking.mockResolvedValue({ patientEmail: "someone@else.com" });
    await request(app).patch(`/api/bookings/${validId}`).send({ action: "cancel" });
    await vi.waitFor(() =>
      expect(mocks.notifyBookingCancelled).toHaveBeenCalledWith(
        expect.anything(),
        "clinic",
      ),
    );
  });
});

describe("POST /api/bookings/:id/reschedule", () => {
  const url = `/api/bookings/${validId}/reschedule`;

  it("rejects an invalid time", async () => {
    expect((await request(app).post(url).send({ start: "soon" })).status).toBe(422);
  });

  it.each([
    [{ ok: false, reason: "not-found" }, 404],
    [{ ok: false, reason: "too-late" }, 409],
    [{ ok: false, reason: "unavailable", message: "Taken." }, 409],
  ])("maps %j to %i", async (result, status) => {
    mocks.rescheduleBooking.mockResolvedValue(result);
    expect((await request(app).post(url).send({ start })).status).toBe(status);
  });

  it("moves the booking and emails the old time", async () => {
    mocks.rescheduleBooking.mockResolvedValue({
      ok: true,
      booking: { bookingId: "b1", start, timezone: "America/Los_Angeles" },
      previousStart: new Date("2026-12-02T17:00:00.000Z"),
    });
    const res = await request(app).post(url).send({ start });
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ id: "b1", start, timezone: "America/Los_Angeles" });
    await vi.waitFor(() =>
      expect(mocks.notifyBookingRescheduled).toHaveBeenCalledTimes(1),
    );
  });
});
