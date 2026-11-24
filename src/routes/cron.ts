import { timingSafeEqual } from "node:crypto";
import { Router } from "express";
import {
  findBookingsNeedingReminder,
  markReminderSent,
  unmarkReminder,
} from "../booking/provider-service.js";
import { getEnv } from "../config/env.js";
import { notifyBookingReminder } from "../email/notify.js";
import { HttpError } from "../lib/http-error.js";

export const cronRouter = Router();

/** Confirmed visits starting within this many hours get a reminder. */
const REMINDER_WINDOW_HOURS = 26;

/** Compares secrets without leaking, through timing, how much of a guess was right. */
function matches(received: string | undefined, expected: string): boolean {
  if (!received) return false;
  const a = Buffer.from(received);
  const b = Buffer.from(`Bearer ${expected}`);
  return a.length === b.length && timingSafeEqual(a, b);
}

/**
 * GET /api/cron/reminders, called once a day by Vercel Cron (see vercel.json).
 * Vercel sends "Authorization: Bearer <CRON_SECRET>"; anything else is refused.
 */
cronRouter.get("/reminders", async (req, res) => {
  const { CRON_SECRET: secret, RESEND_API_KEY: resendKey } = getEnv();
  if (!secret || !matches(req.headers.authorization, secret)) {
    throw new HttpError(401, "Not authorised.");
  }
  if (!resendKey) {
    res.json({ skipped: "RESEND_API_KEY is not set, so no reminders were sent." });
    return;
  }

  const now = new Date();
  const due = await findBookingsNeedingReminder(now, REMINDER_WINDOW_HOURS);
  let sent = 0;

  for (const { id, email } of due) {
    // Claim first so overlapping runs never send the same reminder twice.
    if (!(await markReminderSent(id, now))) continue;
    const result = await notifyBookingReminder(email);
    if (result.sent) sent += 1;
    else await unmarkReminder(id); // try again on the next run
  }

  res.json({ checked: due.length, sent });
});
