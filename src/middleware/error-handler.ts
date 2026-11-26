import type { ErrorRequestHandler } from "express";
import { ZodError } from "zod";
import { HttpError } from "../lib/http-error.js";

const clientErrorMessages: Record<number, string> = {
  400: "Malformed request body",
  413: "Request body is too large",
  415: "Unsupported content type",
};

function clientErrorStatus(err: unknown): number | null {
  if (typeof err !== "object" || err === null) return null;
  const status = (err as { status?: unknown }).status;
  return typeof status === "number" && status >= 400 && status < 500 ? status : null;
}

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

  // The body parser reports problems with the request itself (bad JSON, too large, wrong
  // content type) as errors that carry a 4xx status. Those are the caller's mistake, not ours.
  const status = clientErrorStatus(err);
  if (status) {
    res
      .status(status)
      .json({ error: clientErrorMessages[status] ?? "Request could not be processed" });
    return;
  }

  req.log?.error({ err }, "Unhandled error");
  res.status(500).json({ error: "Something went wrong on our side" });
};
