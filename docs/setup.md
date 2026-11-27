# Setup: database, sign-in and email

This guide gets the API running on your own machine. You will also need the web app,
[lumora-health-client](https://github.com/lamiakajal/lumora-health-client), to use the full site.

## 1. Create a free MongoDB Atlas database

1. Sign up at <https://www.mongodb.com/cloud/atlas> and create a free **M0** cluster.
2. **Database Access**: add a database user (save the password).
3. **Network Access**: add your current IP address. For quick local testing you can allow
   `0.0.0.0/0`, but remove it before going live.
4. **Connect, Drivers**: copy the connection string, replace `<password>` and add the database
   name before the `?`:

   ```
   mongodb+srv://USER:PASSWORD@cluster0.xxxxx.mongodb.net/lumora?retryWrites=true&w=majority
   ```

## 2. Create `.env`

Copy `.env.example` to `.env` and fill it in:

| Variable                       | What to put                                                                                          |
| ------------------------------ | ---------------------------------------------------------------------------------------------------- |
| `MONGODB_URI`                  | The string from step 1.                                                                              |
| `BETTER_AUTH_SECRET`           | 32+ random characters: `node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"` |
| `BETTER_AUTH_URL`              | The address the **browser** uses, which is the web app: `http://localhost:3000`.                     |
| `CLIENT_URL`                   | The web app's address, `http://localhost:3000`. Only this origin may call the API.                   |
| `RESEND_API_KEY`, `EMAIL_FROM` | Optional, see step 5.                                                                                |
| `CRON_SECRET`                  | Optional, 16+ characters, see step 7.                                                                |

`.env` is ignored by Git. Never commit it.

## 3. Run it

```bash
npm install
npm run dev
```

The API listens on <http://localhost:4000>. Check <http://localhost:4000/api/health>.
Then start the web app (it forwards `/api` requests here) and register an account at
<http://localhost:3000/register>.

## 4. Roles

Everyone who registers is a `patient`; nobody can choose a role when signing up.
Register the account first, then give it a role from this folder:

```bash
node --env-file=.env scripts/set-role.mjs you@example.com admin
```

Roles: `patient`, `doctor`, `admin`. Sign out and back in to see the change.

## 5. Email (Resend)

Booking emails (requested, confirmed, cancelled, rescheduled, reminder) are sent through
[Resend](https://resend.com).

1. Create a free Resend account and an API key.
2. Add `RESEND_API_KEY=re_xxxxxxxxx` and, if you like, `EMAIL_FROM` to `.env`.
3. While testing with the shared `onboarding@resend.dev` sender, Resend only delivers to the
   address you signed up to Resend with. To email real patients, verify your own domain and
   change `EMAIL_FROM`.

Without `RESEND_API_KEY` everything still works; emails are only written to the log.

## 6. Doctors

A doctor needs a normal account first. Then link it to a doctor on the site:

```bash
node --env-file=.env scripts/link-doctor.mjs doctor@example.com amelia-hart
```

The second value is the doctor's address on the web app (`/doctors/amelia-hart`). Administrators
can also link accounts from the admin dashboard. After signing out and in, the doctor sees
`/dashboard`, where they confirm visits, set weekly hours and add time off.

## 7. Daily reminders

`vercel.json` asks Vercel to call `/api/cron/reminders` once a day. Set `CRON_SECRET` in the
Vercel project's environment variables. Vercel sends it as `Authorization: Bearer <secret>` and
the route refuses anything else. To try it locally:

```bash
curl -H "Authorization: Bearer $CRON_SECRET" http://localhost:4000/api/cron/reminders
```

## 8. Deploy to Vercel

1. Import this repository as a new Vercel project. Name it, for example,
   `lumora-health-lamiakajal-server`.
2. Add the environment variables from `.env.example`. Set `CLIENT_URL` and `BETTER_AUTH_URL` to
   the web app's address, for example `https://lumora-health-lamiakajal.vercel.app`.
3. In MongoDB Atlas, allow connections from Vercel. Functions have no fixed address, so this
   means allowing `0.0.0.0/0`, protected by a strong database password.
4. Deploy, then open `/api/health` on the new address.
5. In the web app's project, set `API_URL` to this server's address and redeploy it.
