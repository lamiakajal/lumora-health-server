import { waitUntil } from "@vercel/functions";
import type { Response } from "express";
import { createLogger } from "./logger.js";

const log = createLogger();

/**
 * Runs slow follow-up work, such as sending an email, once the response is finished, so a
 * slow mail server never slows the request down. Failures are logged, not thrown.
 *
 * On Vercel a function can be frozen as soon as the response is sent. Registering the work
 * with waitUntil keeps it alive until it completes; elsewhere waitUntil does nothing and the
 * work simply runs.
 */
export function afterResponse(res: Response, task: () => Promise<unknown>): void {
  const finished = new Promise<void>((resolve) => {
    // "close" fires after a normal finish and also when the client hangs up early.
    res.once("close", () => {
      task()
        .catch((err: unknown) => log.error({ err }, "Background task failed"))
        .finally(resolve);
    });
  });
  waitUntil(finished);
}
