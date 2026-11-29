import type { RequestHandler } from "express";

/** Personal data must never be kept by a browser cache or a shared proxy. */
export const noStore: RequestHandler = (_req, res, next) => {
  res.set("Cache-Control", "no-store");
  next();
};
