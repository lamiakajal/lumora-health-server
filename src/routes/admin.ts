import { Router } from "express";
import {
  getAdminOverview,
  linkDoctorAccount,
  setProviderActive,
} from "../admin/service.js";
import { HttpError } from "../lib/http-error.js";
import { parseBody } from "../lib/validate.js";
import { requireAdmin } from "../middleware/auth.js";
import { linkDoctorSchema, setActiveSchema } from "../validation/admin.js";

export const adminRouter = Router();

adminRouter.use(...requireAdmin);

/** GET /api/admin/overview: totals, revenue, bookings and doctors for the admin dashboard. */
adminRouter.get("/overview", async (_req, res) => {
  res.json(await getAdminOverview(new Date()));
});

/** PATCH /api/admin/doctors/:slug with { "active": true | false } */
adminRouter.patch("/doctors/:slug", async (req, res) => {
  const input = parseBody(setActiveSchema, req.body, "That request is not supported.");
  const result = await setProviderActive(String(req.params.slug), input.active);
  if (!result.ok) throw HttpError.notFound(result.error);
  res.json({ ok: true });
});

/** POST /api/admin/doctors/:slug with { "email": "doctor@example.com" } links an account to this doctor. */
adminRouter.post("/doctors/:slug", async (req, res) => {
  const input = parseBody(linkDoctorSchema, req.body, "Enter a valid email.");

  let result;
  try {
    result = await linkDoctorAccount(String(req.params.slug), input.email);
  } catch {
    throw HttpError.conflict(
      "We could not link that account. It may already belong to another doctor.",
    );
  }
  if (!result.ok) throw HttpError.notFound(result.error);
  res.json({ ok: true });
});
