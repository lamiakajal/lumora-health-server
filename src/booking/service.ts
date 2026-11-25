import mongoose, { type Types } from "mongoose";
import type { Doctor } from "../catalog/doctors.js";
import { AvailabilityModel, BookingModel, ProviderModel } from "../db/models/index.js";
import { connectToDatabase } from "../db/mongoose.js";
import { getDoctorBySlug } from "../catalog/lookup.js";
import {
  isDuplicateKeyError,
  placeBooking,
  placeReschedule,
  SlotUnavailableError,
  type BookingRepo,
  type RescheduleRepo,
} from "./create.js";
import {
  defaultAvailability,
  MIN_NOTICE_MINUTES,
  priceCentsFor,
  SLOT_MINUTES,
  type VisitType,
} from "./defaults.js";
import { canReschedule } from "./policy.js";
import {
  generateSlots,
  type AvailabilityConfig,
  type DaySlots,
  type Interval,
} from "./slots.js";
import { activeStatuses, type BookingStatus } from "./status.js";
import type { BookingEmailData } from "../email/templates.js";
import type { BookingSummary, ProviderBooking } from "./types.js";
import { addDays, localDateOf, zonedTimeToUtc } from "./time.js";

const DAY_MS = 24 * 60 * 60_000;

/** The doctor's saved schedule, or sensible default hours until one is saved. */
export async function loadAvailability(doctor: Doctor): Promise<AvailabilityConfig> {
  await connectToDatabase();
  const provider = await ProviderModel.findOne({ slug: doctor.slug }).lean();
  if (!provider) return defaultAvailability(doctor);

  const saved = await AvailabilityModel.findOne({ providerId: provider._id }).lean();
  if (!saved) return { ...defaultAvailability(doctor), timezone: provider.timezone };

  return {
    timezone: provider.timezone,
    weekly: saved.weekly.map((rule) => ({
      dayOfWeek: rule.dayOfWeek,
      start: rule.start,
      end: rule.end,
    })),
    slotMinutes: saved.slotMinutes,
    bufferMinutes: saved.bufferMinutes,
    timeOff: saved.timeOff.map((off) => ({ start: off.start, end: off.end })),
  };
}

async function findBusy(
  providerId: Types.ObjectId,
  from: Date,
  to: Date,
): Promise<Interval[]> {
  const rows = await BookingModel.find({
    providerId,
    status: { $in: [...activeStatuses] },
    start: { $lt: to },
    end: { $gt: from },
  })
    .select({ start: 1, end: 1 })
    .lean();
  return rows.map((row) => ({ start: row.start, end: row.end }));
}

async function findBusyBySlug(slug: string, from: Date, to: Date): Promise<Interval[]> {
  const provider = await ProviderModel.findOne({ slug }).select({ _id: 1 }).lean();
  return provider ? findBusy(provider._id, from, to) : [];
}

/** Open slots for the next `days` local days, with already booked times removed. */
export async function getDoctorSlots(
  doctor: Doctor,
  days: number,
  now: Date,
): Promise<{ config: AvailabilityConfig; days: DaySlots[] }> {
  const loaded = await loadAvailability(doctor);
  // A doctor who is switched off by an admin shows an empty calendar.
  const config = (await isProviderActive(doctor.slug))
    ? loaded
    : { ...loaded, weekly: [] };
  const today = localDateOf(now, config.timezone);
  const rangeEnd = zonedTimeToUtc(addDays(today, days + 1), "00:00", config.timezone);
  const busy = await findBusyBySlug(
    doctor.slug,
    new Date(now.getTime() - DAY_MS),
    rangeEnd,
  );

  return {
    config,
    days: generateSlots(today, days, config, {
      now,
      minNoticeMinutes: MIN_NOTICE_MINUTES,
      busy,
    }),
  };
}

/** Doctors are active unless an admin has switched them off. */
export async function isProviderActive(slug: string): Promise<boolean> {
  await connectToDatabase();
  const provider = await ProviderModel.findOne({ slug }).select({ active: 1 }).lean();
  return provider ? provider.active !== false : true;
}

async function ensureProvider(doctor: Doctor, timezone: string) {
  const find = () =>
    ProviderModel.findOneAndUpdate(
      { slug: doctor.slug },
      {
        $setOnInsert: {
          slug: doctor.slug,
          name: doctor.name,
          serviceSlugs: [doctor.serviceSlug],
          timezone,
          active: true,
        },
      },
      { upsert: true, new: true },
    );
  try {
    return await find();
  } catch (error) {
    // Two first-ever bookings at once can both try to create the provider. Just read it.
    if (isDuplicateKeyError(error)) return find();
    throw error;
  }
}

type CreateArgs = {
  patientId: string;
  patientName: string;
  patientEmail: string;
  doctor: Doctor;
  start: Date;
  visitType: VisitType;
  reason: string;
};

export async function createBookingForPatient({
  patientId,
  patientName,
  patientEmail,
  doctor,
  start,
  visitType,
  reason,
}: CreateArgs) {
  if (!(await isProviderActive(doctor.slug))) {
    throw new SlotUnavailableError("This doctor is not taking bookings right now.");
  }
  const config = await loadAvailability(doctor);
  const provider = await ensureProvider(doctor, config.timezone);

  const repo: BookingRepo = {
    findBusy: (from, to) => findBusy(provider._id, from, to),
    async insert(booking) {
      const created = await BookingModel.create({
        ...booking,
        providerId: provider._id,
        status: "pending",
      });
      return { id: String(created._id) };
    },
  };

  const result = await placeBooking({
    repo,
    config,
    booking: {
      patientId,
      patientName,
      patientEmail,
      providerSlug: doctor.slug,
      serviceSlug: doctor.serviceSlug,
      start,
      visitType,
      reason,
      priceCents: priceCentsFor(doctor, visitType),
    },
    now: new Date(),
    durationMinutes: SLOT_MINUTES,
    minNoticeMinutes: MIN_NOTICE_MINUTES,
  });

  return { ...result, timezone: config.timezone };
}

export type BookingRow = {
  _id: Types.ObjectId;
  patientName?: string | null;
  patientEmail?: string | null;
  providerSlug: string;
  start: Date;
  end: Date;
  timezone: string;
  status: string;
  visitType: string;
  reason?: string | null;
  priceCents: number;
};

function toSummary(row: BookingRow): BookingSummary {
  const doctor = getDoctorBySlug(row.providerSlug);
  return {
    id: String(row._id),
    doctorSlug: row.providerSlug,
    doctorName: doctor?.name ?? "Your doctor",
    specialty: doctor?.specialty ?? "",
    start: row.start.toISOString(),
    end: row.end.toISOString(),
    timezone: row.timezone,
    status: row.status as BookingStatus,
    visitType: row.visitType === "video" ? "video" : "in-person",
    reason: row.reason ?? "",
    priceCents: row.priceCents,
  };
}

export function toProviderBooking(row: BookingRow): ProviderBooking {
  return {
    ...toSummary(row),
    patientName: row.patientName ?? "Patient",
    patientEmail: row.patientEmail ?? "",
  };
}

/** Everything an email about this booking needs. */
export function toEmailData(row: BookingRow): BookingEmailData {
  const summary = toSummary(row);
  return {
    bookingId: summary.id,
    patientName: row.patientName ?? "there",
    patientEmail: row.patientEmail ?? "",
    doctorName: summary.doctorName,
    specialty: summary.specialty,
    start: summary.start,
    timezone: summary.timezone,
    visitType: summary.visitType,
    reason: summary.reason,
  };
}

/** A patient's appointments, soonest first. */
export async function listBookings(patientId: string): Promise<BookingSummary[]> {
  await connectToDatabase();
  const rows = await BookingModel.find({ patientId }).sort({ start: 1 }).lean();
  return rows.map((row) => toSummary(row as unknown as BookingRow));
}

type CancelArgs = { bookingId: string; userId: string; isAdmin: boolean; reason: string };

/** Cancels a pending or confirmed booking and returns it (for the email). Patients can only cancel their own. */
export async function cancelBooking({
  bookingId,
  userId,
  isAdmin,
  reason,
}: CancelArgs): Promise<BookingEmailData | null> {
  if (!mongoose.isValidObjectId(bookingId)) return null;
  await connectToDatabase();

  const updated = await BookingModel.findOneAndUpdate(
    {
      _id: bookingId,
      status: { $in: [...activeStatuses] }, // only pending or confirmed can be cancelled
      ...(isAdmin ? {} : { patientId: userId }),
    },
    { $set: { status: "cancelled", cancelledAt: new Date(), cancelReason: reason } },
    { new: true },
  ).lean();
  return updated ? toEmailData(updated as unknown as BookingRow) : null;
}

type RescheduleArgs = {
  bookingId: string;
  userId: string;
  isAdmin: boolean;
  newStart: Date;
  now: Date;
};

export type RescheduleResult =
  | { ok: true; booking: BookingEmailData; previousStart: Date }
  | { ok: false; reason: "not-found" | "too-late" | "unavailable"; message?: string };

/** Moves a visit to another open slot. It goes back to "pending" so the doctor confirms the new time. */
export async function rescheduleBooking({
  bookingId,
  userId,
  isAdmin,
  newStart,
  now,
}: RescheduleArgs): Promise<RescheduleResult> {
  if (!mongoose.isValidObjectId(bookingId)) return { ok: false, reason: "not-found" };
  await connectToDatabase();

  const current = await BookingModel.findOne({
    _id: bookingId,
    ...(isAdmin ? {} : { patientId: userId }),
  }).lean();
  if (!current) return { ok: false, reason: "not-found" };

  const doctor = getDoctorBySlug(current.providerSlug);
  if (!doctor) return { ok: false, reason: "not-found" };
  if (!canReschedule(current.status as BookingStatus, current.start, now, { isAdmin })) {
    return { ok: false, reason: "too-late" };
  }
  if (!(await isProviderActive(doctor.slug))) {
    return {
      ok: false,
      reason: "unavailable",
      message: "This doctor is not taking bookings right now.",
    };
  }

  const config = await loadAvailability(doctor);
  const durationMinutes = Math.round(
    (current.end.getTime() - current.start.getTime()) / 60_000,
  );
  // A holder object, because TypeScript cannot see a plain variable being set inside the callback below.
  const moved: { row: BookingRow | null } = { row: null };

  const repo: RescheduleRepo = {
    findBusy: (from, to) => findBusy(current.providerId, from, to),
    async move(start, end) {
      const updated = await BookingModel.findOneAndUpdate(
        // Only a visit that is still pending or confirmed can be moved.
        { _id: bookingId, status: { $in: [...activeStatuses] } },
        {
          $set: {
            start,
            end,
            status: "pending",
            previousStart: current.start,
            rescheduledAt: now,
          },
          $unset: { reminderSentAt: 1 },
        },
        { new: true },
      ).lean();
      moved.row = (updated as unknown as BookingRow | null) ?? null;
      return Boolean(updated);
    },
  };

  try {
    await placeReschedule({
      repo,
      config,
      current: { start: current.start, end: current.end },
      newStart,
      now,
      durationMinutes,
      minNoticeMinutes: MIN_NOTICE_MINUTES,
    });
  } catch (error) {
    if (error instanceof SlotUnavailableError)
      return { ok: false, reason: "unavailable", message: error.message };
    throw error;
  }

  if (!moved.row) return { ok: false, reason: "not-found" };
  return { ok: true, booking: toEmailData(moved.row), previousStart: current.start };
}
