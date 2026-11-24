import { Router } from "express";
import { SlotUnavailableError } from "../booking/create.js";
import {
  cancelBooking,
  createBookingForPatient,
  listBookings,
  rescheduleBooking,
} from "../booking/service.js";
import { getDoctorBySlug } from "../catalog/lookup.js";
import {
  notifyBookingCancelled,
  notifyBookingRequested,
  notifyBookingRescheduled,
} from "../email/notify.js";
import { afterResponse } from "../lib/background.js";
import { HttpError } from "../lib/http-error.js";
import { isObjectId, parseBody } from "../lib/validate.js";
import { requireAuth } from "../middleware/auth.js";
import {
  bookingRequestSchema,
  cancelRequestSchema,
  rescheduleRequestSchema,
} from "../validation/booking.js";

export const bookingsRouter = Router();

bookingsRouter.use(requireAuth);

/** GET /api/bookings: the signed-in patient's appointments, soonest first. */
bookingsRouter.get("/", async (req, res) => {
  const bookings = await listBookings(req.auth!.userId);
  res.json({ bookings });
});

/** POST /api/bookings: book a slot for the signed-in patient. */
bookingsRouter.post("/", async (req, res) => {
  const auth = req.auth!;
  const input = parseBody(
    bookingRequestSchema,
    req.body,
    "Please check the details and try again.",
  );

  const doctor = getDoctorBySlug(input.doctorSlug);
  if (!doctor) throw HttpError.notFound("We could not find that doctor.");
  if (input.visitType === "video" && !doctor.telehealth) {
    throw HttpError.unprocessable("This doctor does not offer video visits.");
  }

  let booking;
  try {
    booking = await createBookingForPatient({
      patientId: auth.userId,
      patientName: auth.name,
      patientEmail: auth.email,
      doctor,
      start: new Date(input.start),
      visitType: input.visitType,
      reason: input.reason,
    });
  } catch (error) {
    if (error instanceof SlotUnavailableError) throw HttpError.conflict(error.message);
    throw error;
  }

  res.status(201).json({
    id: booking.id,
    start: booking.start.toISOString(),
    end: booking.end.toISOString(),
    timezone: booking.timezone,
  });

  afterResponse(res, () =>
    notifyBookingRequested({
      bookingId: booking.id,
      patientName: auth.name,
      patientEmail: auth.email,
      doctorName: doctor.name,
      specialty: doctor.specialty,
      start: booking.start.toISOString(),
      timezone: booking.timezone,
      visitType: input.visitType,
      reason: input.reason,
    }),
  );
});

/** PATCH /api/bookings/:id with { "action": "cancel" } */
bookingsRouter.patch("/:id", async (req, res) => {
  const auth = req.auth!;
  const input = parseBody(
    cancelRequestSchema,
    req.body,
    "That request is not supported.",
  );
  const id = String(req.params.id);
  if (!isObjectId(id)) throw HttpError.notFound("We could not cancel that appointment.");

  const cancelled = await cancelBooking({
    bookingId: id,
    userId: auth.userId,
    isAdmin: auth.role === "admin",
    reason: input.reason,
  });
  if (!cancelled) throw HttpError.notFound("We could not cancel that appointment.");

  res.json({ ok: true });

  // An admin cancelling someone else's visit counts as the clinic cancelling.
  const byClinic = auth.role === "admin" && cancelled.patientEmail !== auth.email;
  afterResponse(res, () =>
    notifyBookingCancelled(cancelled, byClinic ? "clinic" : "patient"),
  );
});

/** POST /api/bookings/:id/reschedule with { "start": "<ISO time>" } */
bookingsRouter.post("/:id/reschedule", async (req, res) => {
  const auth = req.auth!;
  const input = parseBody(rescheduleRequestSchema, req.body, "Choose a valid time.");
  const id = String(req.params.id);
  if (!isObjectId(id)) throw HttpError.notFound("We could not find that appointment.");

  const result = await rescheduleBooking({
    bookingId: id,
    userId: auth.userId,
    isAdmin: auth.role === "admin",
    newStart: new Date(input.start),
    now: new Date(),
  });

  if (!result.ok) {
    if (result.reason === "not-found") {
      throw HttpError.notFound("We could not find that appointment.");
    }
    if (result.reason === "too-late") {
      throw HttpError.conflict(
        "This visit is too close to change online. Please call us and we will help.",
      );
    }
    throw HttpError.conflict(result.message ?? "That time is no longer available.");
  }

  res.json({
    id: result.booking.bookingId,
    start: result.booking.start,
    timezone: result.booking.timezone,
  });

  afterResponse(res, () =>
    notifyBookingRescheduled(result.booking, result.previousStart.toISOString()),
  );
});
