# How booking works

## Slots

A doctor's availability is a set of weekly rules written in **their own time zone** (for example
Monday 09:00-12:00 and 13:00-17:00 in `America/Los_Angeles`), plus holidays and time off.
`src/booking/slots.ts` turns those rules into real UTC time slots for any date. It handles
daylight saving time, hides slots that are too soon (2 hours notice), hides slots that overlap
time off, and hides slots that are already booked.

Until a doctor's own schedule is saved in the database, `defaults.ts` supplies weekday hours.

## Booking safely

`POST /api/bookings` does not trust the browser. `placeBooking` (`src/booking/create.ts`):

1. Works out the open slots again on the server.
2. Checks the requested start time is one of them.
3. Inserts the booking.

If two patients click the same slot at the same moment, the database refuses the second insert
because of a **unique partial index** on `(providerId, start)` for pending and confirmed bookings
(`src/db/models/booking.ts`). The second patient gets a friendly "that time was just taken"
message (HTTP 409) and the calendar reloads.

## Statuses

`pending -> confirmed -> completed`, and `pending` or `confirmed -> cancelled`. Completed and
cancelled are final (`src/booking/status.ts`). Cancelling frees the slot.

## Rescheduling

Patients can move a pending or confirmed visit up to 24 hours before it starts (`policy.ts`;
admins can move any visit that has not started). The same safety checks as a new booking apply
(`placeReschedule` in `create.ts`): open slots are worked out again on the server, the booking's
own old time never blocks its new one, and the unique index stops two people taking one slot.
A moved visit goes back to _pending_ so the doctor confirms the new time.

## Emails

`src/email` builds the messages (`templates.ts`, plain text plus HTML, every patient-supplied
value escaped) and sends them with Resend (`send.ts`). Sending never throws: a failed email cannot
break a booking. Emails go out after the response is sent through `afterResponse`
(`src/lib/background.ts`), which uses Vercel's `waitUntil` so the work finishes even after the
response has been returned.

| Event                     | Email                                       |
| ------------------------- | ------------------------------------------- |
| Patient books             | "Appointment requested"                     |
| Doctor confirms           | "Your appointment is confirmed"             |
| Patient or clinic cancels | "Appointment cancelled"                     |
| Patient reschedules       | "Appointment rescheduled"                   |
| Day before the visit      | "Your appointment is coming up" (daily job) |

## Doctor and admin access

Doctors (`role: doctor`) manage only their own bookings and hours. Administrators (`role: admin`)
see everything and manage doctors. Routes for roles a caller does not have answer `404`, so staff
endpoints are not advertised to patients. See `src/middleware/auth.ts`.

## Tests

- `time.test.ts`: time zones and daylight saving days.
- `slots.test.ts`: slot generation, buffers, time off, notice, double booking.
- `create.test.ts`: two patients racing for one slot, only one wins.
- `status.test.ts`: allowed status changes.
- `src/routes/*.test.ts`: every endpoint, with its auth, validation and error answers.
