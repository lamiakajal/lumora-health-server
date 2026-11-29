import type { Response } from "express";
import { createLogger } from "./logger.js";

const log = createLogger();

/**
 * Runs slow follow-up work, such as sending an email, once the response has gone out,
 * so a slow mail server never slows the request down. Failures are logged, not thrown.
 */
export function afterResponse(res: Response, task: () => Promise<unknown>): void {
  res.once("finish", () => {
    task().catch((err: unknown) => log.error({ err }, "Background task failed"));
  });
}
