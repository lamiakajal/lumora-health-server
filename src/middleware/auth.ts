import type { RequestHandler } from "express";
import { fromNodeHeaders } from "better-auth/node";
import { auth } from "../auth/server.js";
import { hasRole, normalizeRole, type Role } from "../auth/roles.js";
import { getProviderForUser, type ProviderProfile } from "../booking/provider-service.js";
import { HttpError } from "../lib/http-error.js";

export type AuthContext = {
  userId: string;
  name: string;
  email: string;
  role: Role;
};

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      /** Set by requireAuth and the role guards built on it. */
      auth?: AuthContext;
      /** The doctor profile linked to the account. Only set by loadProvider. */
      provider?: ProviderProfile | null;
    }
  }
}

/** Rejects the request unless the caller has a valid session cookie. */
export const requireAuth: RequestHandler = async (req, _res, next) => {
  const session = await auth.api.getSession({ headers: fromNodeHeaders(req.headers) });
  if (!session) throw HttpError.unauthorized("Please sign in.");

  req.auth = {
    userId: session.user.id,
    name: session.user.name,
    email: session.user.email,
    role: normalizeRole((session.user as { role?: unknown }).role),
  };
  next();
};

/**
 * Only lets the listed roles through. Everyone else gets the same answer as a missing
 * route, so staff-only endpoints are not advertised to patients.
 */
export function requireRole(...allowed: Role[]): RequestHandler[] {
  const guard: RequestHandler = (req, _res, next) => {
    if (!req.auth || !hasRole(req.auth.role, allowed)) throw HttpError.notFound();
    next();
  };
  return [requireAuth, guard];
}

export const requireStaff = requireRole("doctor", "admin");
export const requireAdmin = requireRole("admin");

/** Adds the doctor profile for signed-in doctors. Administrators get null. */
export const loadProvider: RequestHandler = async (req, _res, next) => {
  req.provider =
    req.auth?.role === "doctor" ? await getProviderForUser(req.auth.userId) : null;
  next();
};
