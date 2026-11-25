import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => {
  // The route reads the shared config, so the secrets have to exist before it loads.
  process.env.CRON_SECRET = "c".repeat(24);
  process.env.RESEND_API_KEY = "re_test_key";
  return {
    getSession: vi.fn(),
    findBookingsNeedingReminder: vi.fn(),
    markReminderSent: vi.fn(),
    unmarkReminder: vi.fn(),
    notifyBookingReminder: vi.fn(),
  };
});

vi.mock("../auth/server.js", () => ({
  auth: { api: { getSession: mocks.getSession }, handler: vi.fn() },
}));
vi.mock("../booking/provider-service.js", () => ({
  findBookingsNeedingReminder: mocks.findBookingsNeedingReminder,
  markReminderSent: mocks.markReminderSent,
  unmarkReminder: mocks.unmarkReminder,
  getProviderForUser: vi.fn(),
}));
vi.mock("../email/notify.js", () => ({
  notifyBookingReminder: mocks.notifyBookingReminder,
}));

const { buildTestApp } = await import("../test/app.js");
const app = buildTestApp();
const bearer = `Bearer ${"c".repeat(24)}`;

beforeEach(() => vi.clearAllMocks());

describe("GET /api/cron/reminders", () => {
  it("refuses a missing or wrong secret", async () => {
    expect((await request(app).get("/api/cron/reminders")).status).toBe(401);
    const wrong = await request(app)
      .get("/api/cron/reminders")
      .set("Authorization", "Bearer nope");
    expect(wrong.status).toBe(401);
    expect(mocks.findBookingsNeedingReminder).not.toHaveBeenCalled();
  });

  it("sends each due reminder once and retries failures later", async () => {
    mocks.findBookingsNeedingReminder.mockResolvedValue([
      { id: "a", email: { id: "a" } },
      { id: "b", email: { id: "b" } },
      { id: "c", email: { id: "c" } },
    ]);
    mocks.markReminderSent.mockImplementation(async (id: string) => id !== "c");
    mocks.notifyBookingReminder.mockImplementation(async (email: { id: string }) => ({
      sent: email.id === "a",
    }));

    const res = await request(app)
      .get("/api/cron/reminders")
      .set("Authorization", bearer);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ checked: 3, sent: 1 });
    // "b" failed to send, so its claim is released; "c" was already claimed elsewhere.
    expect(mocks.unmarkReminder).toHaveBeenCalledTimes(1);
    expect(mocks.unmarkReminder).toHaveBeenCalledWith("b");
    expect(mocks.notifyBookingReminder).toHaveBeenCalledTimes(2);
  });
});
