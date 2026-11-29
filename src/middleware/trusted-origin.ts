import type { RequestHandler } from "express";
import { HttpError } from "../lib/http-error.js";

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

/**
 * Blocks requests that change data when a browser says they came from another website.
 * Cookies are already SameSite=Lax and CORS only allows the web app, so this is a second
 * layer: even if one of those were misconfigured, a foreign page could not act as the user.
 * Requests without an Origin header (scripts, curl) carry no browser cookies and pass through.
 */
export function requireTrustedOrigin(allowedOrigins: readonly string[]): RequestHandler {
  const allowed = new Set(allowedOrigins);
  return (req, _res, next) => {
    const origin = req.headers.origin;
    if (SAFE_METHODS.has(req.method) || !origin || allowed.has(origin)) {
      next();
      return;
    }
    next(HttpError.forbidden("Cross-site request blocked."));
  };
}
