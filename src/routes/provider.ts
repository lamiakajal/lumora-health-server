import { Router } from "express";
import { validateTimeOff, validateWeeklyRules } from "../booking/availability-rules.js";
import {
  changeBookingStatus,
  getEditorAvailability,
  listProviderBookings,
  saveAvailability,
} from "../booking/provider-service.js";
import { notifyBookingCancelled, notifyBookingConfirmed } from "../email/notify.js";
import { afterResponse } from "../lib/background.js";
import { HttpError } from "../lib/http-error.js";
import { isObjectId, parseBody } from "../lib/validate.js";
import { loadProvider, requireRole, requireStaff } from "../middleware/auth.js";
import { availabilitySchema, statusActionSchema } from "../validation/provider.js";

export const providerRouter = Router();

const NOT_LINKED = "Your account is not linked to a doctor profile yet.";

const statusFailures = {
  "not-found": () => HttpError.notFound("We could not find that appointment."),
  invalid: () =>
    HttpError.conflict("That appointment can no longer be changed that way."),
  "too-early": () =>
    HttpError.conflict("A visit can only be marked completed after it has started."),
} as const;

/** GET /api/provider/dashboard: everything the doctor dashboard shows (doctors only). */
providerRouter.get(
  "/dashboard",
  ...requireRole("doctor"),
  loadProvider,
  async (req, res) => {
    const provider = req.provider;
    if (!provider) {
      res.json({ provider: null });
      return;
    }

    const [bookings, availability] = await Promise.all([
      listProviderBookings(provider._id),
      getEditorAvailability(provider),
    ]);
    res.json({
      provider: { slug: provider.slug, name: provider.name, timezone: provider.timezone },
      bookings,
      availability,
    });
  },
);

/** PUT /api/provider/availability: save the signed-in doctor's weekly hours and time off. */
providerRouter.put("/availability", ...requireStaff, loadProvider, async (req, res) => {
  if (!req.provider) throw HttpError.forbidden(NOT_LINKED);

  const input = parseBody(
    availabilitySchema,
    req.body,
    "Please check your hours and try again.",
  );
  const problem = validateWeeklyRules(input.weekly) ?? validateTimeOff(input.timeOff);
  if (problem) throw HttpError.unprocessable(problem);

  await saveAvailability({ provider: req.provider, ...input });
  res.json({ ok: true });
});

/** PATCH /api/provider/bookings/:id with { "action": "confirm" | "complete" | "cancel" } */
providerRouter.patch("/bookings/:id", ...requireStaff, loadProvider, async (req, res) => {
  const auth = req.auth!;
  // A doctor who is not linked to a profile has no bookings to manage.
  if (auth.role === "doctor" && !req.provider) throw HttpError.forbidden(NOT_LINKED);

  const input = parseBody(statusActionSchema, req.body, "That request is not supported.");
  const id = String(req.params.id);
  if (!isObjectId(id)) throw HttpError.notFound("We could not find that appointment.");

  const result = await changeBookingStatus({
    bookingId: id,
    action: input.action,
    providerId: auth.role === "admin" ? null : req.provider!._id,
    now: new Date(),
  });
  if (!result.ok) throw statusFailures[result.reason]();

  res.json({ ok: true, status: result.status });

  if (input.action === "confirm")
    afterResponse(res, () => notifyBookingConfirmed(result.booking));
  if (input.action === "cancel") {
    afterResponse(res, () => notifyBookingCancelled(result.booking, "clinic"));
  }
});
