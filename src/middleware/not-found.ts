import type { RequestHandler } from "express";
import { HttpError } from "../lib/http-error.js";

export const notFound: RequestHandler = (req, _res, next) => {
  next(HttpError.notFound(`No route for ${req.method} ${req.path}`));
};
