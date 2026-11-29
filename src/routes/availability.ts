import { Router } from "express";
import { getDoctorBySlug } from "../catalog/lookup.js";
import { MAX_DAYS_AHEAD, SLOT_MINUTES } from "../booking/defaults.js";
import { getDoctorSlots } from "../booking/service.js";
import { timeZoneLabel } from "../booking/time.js";
import type { AvailabilityResponse } from "../booking/types.js";
import { HttpError } from "../lib/http-error.js";

export const availabilityRouter = Router();

const DEFAULT_DAYS = 14;

/** GET /api/availability?doctor=amelia-hart&days=14 (public) */
availabilityRouter.get("/", async (req, res) => {
  const slug = typeof req.query.doctor === "string" ? req.query.doctor : "";
  const doctor = getDoctorBySlug(slug);
  if (!doctor) throw HttpError.notFound("We could not find that doctor.");

  const requested = Number(req.query.days ?? DEFAULT_DAYS);
  const days = Number.isFinite(requested)
    ? Math.min(Math.max(Math.floor(requested), 1), MAX_DAYS_AHEAD)
    : DEFAULT_DAYS;
  const now = new Date();

  const result = await getDoctorSlots(doctor, days, now);
  const body: AvailabilityResponse = {
    timezone: result.config.timezone,
    timezoneLabel: timeZoneLabel(now, result.config.timezone),
    durationMinutes: SLOT_MINUTES,
    days: result.days.map((day) => ({
      date: day.date,
      slots: day.slots.map((slot) => slot.start.toISOString()),
    })),
  };
  res.json(body);
});
