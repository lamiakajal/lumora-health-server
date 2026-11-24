import pino from "pino";

export function createLogger(level = process.env.LOG_LEVEL ?? "info") {
  return pino({
    level,
    // Keep credentials out of the logs even if a handler logs a whole request.
    redact: [
      "req.headers.authorization",
      "req.headers.cookie",
      "res.headers['set-cookie']",
    ],
  });
}

export type Logger = ReturnType<typeof createLogger>;
