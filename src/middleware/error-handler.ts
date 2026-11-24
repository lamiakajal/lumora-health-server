import type { ErrorRequestHandler } from "express";
import { ZodError } from "zod";
import { HttpError } from "../lib/http-error.js";

export const errorHandler: ErrorRequestHandler = (err, req, res, _next) => {
  if (err instanceof ZodError) {
    res.status(400).json({
      error: "Invalid request",
      details: err.issues.map((issue) => ({
        path: issue.path.join("."),
        message: issue.message,
      })),
    });
    return;
  }

  if (err instanceof HttpError) {
    res
      .status(err.status)
      .json({ error: err.message, details: err.details, fields: err.fields });
    return;
  }

  // Malformed JSON bodies surface from express.json as a 400 with a status field.
  if (typeof err === "object" && err !== null && "status" in err && err.status === 400) {
    res.status(400).json({ error: "Malformed request body" });
    return;
  }

  req.log?.error({ err }, "Unhandled error");
  res.status(500).json({ error: "Something went wrong on our side" });
};
