# Manual test checklist

The automated tests mock the database, so run this list once against a real MongoDB database
(local web app on port 3000, API on port 4000) before you deploy, and again after deploying.

## Sign in and roles

- [ ] Register at `/register`. You land in the patient portal.
- [ ] Sign out and sign in again with the same account.
- [ ] A wrong password shows an error. Five wrong attempts in a minute are refused (HTTP 429).
- [ ] Try to choose your own role while signing up, then confirm the account is still a patient:

  ```bash
  curl -s -X POST http://localhost:3000/api/auth/sign-up/email \
    -H "Content-Type: application/json" -H "Origin: http://localhost:3000" \
    -d '{"name":"Role Test","email":"roletest@example.com","password":"correct-horse-9","role":"admin"}'
  ```

  Open `/admin` while signed in as that account: it must show a 404.

- [ ] `node --env-file=.env scripts/set-role.mjs you@example.com admin`, sign out and in, and
      `/admin` opens.

## Booking

- [ ] `/book`: pick a doctor, a day and a time, then submit. The booking appears in the portal as
      _pending_.
- [ ] Book the same slot from a second account (or a private window). The second attempt says the
      time was just taken.
- [ ] Reschedule the booking to another time. It goes back to _pending_.
- [ ] Cancel the booking. The slot becomes available again.
- [ ] With `RESEND_API_KEY` set, the matching emails arrive. Without it, the API log lists them.

## Doctor dashboard

- [ ] `node --env-file=.env scripts/link-doctor.mjs doctor@example.com amelia-hart`, sign in as
      that account, and `/dashboard` opens.
- [ ] Confirm a pending visit, then mark it completed once its time has passed.
- [ ] Change the weekly hours and add a day of time off. `/book` no longer offers those times.
- [ ] A patient account sees a 404 on `/dashboard`.

## Admin dashboard

- [ ] The overview shows totals, the weekly chart and the bookings table.
- [ ] Switch a doctor off: they stop appearing as bookable. Switch them on again.
- [ ] Link a doctor's account by email.

## Security spot checks

- [ ] A data-changing request with a foreign origin is refused:

  ```bash
  curl -i -X POST http://localhost:4000/api/bookings \
    -H "Origin: https://evil.example" -H "Content-Type: application/json" -d '{}'
  ```

  Expect `403 Cross-site request blocked.`

- [ ] The reminder endpoint refuses a missing or wrong secret (`401`) and accepts the right one.
- [ ] In the browser's developer tools, the session cookie is marked `HttpOnly`, and on the
      deployed site also `Secure`.
- [ ] Response headers on the deployed web app include `Content-Security-Policy`,
      `X-Frame-Options` and `Strict-Transport-Security`.

## After deploying

- [ ] `https://<server>/api/health` answers `{"status":"ok"}`.
- [ ] Sign in works on the deployed web app, in two different browsers.
- [ ] Open the site while signed out and click every link in the header and footer.
- [ ] `https://<web app>/sitemap.xml` and `/robots.txt` list the Vercel address, not `localhost`.
