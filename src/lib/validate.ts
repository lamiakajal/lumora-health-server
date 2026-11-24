import type { ZodType } from "zod";
import { HttpError } from "./http-error.js";

/** Turns zod issues into one message per field, keeping the first issue for each. */
export function fieldErrors(
  issues: readonly { path: readonly PropertyKey[]; message: string }[],
): Record<string, string> {
  const result: Record<string, string> = {};
  for (const issue of issues) {
    const key = String(issue.path[0] ?? "form");
    if (!(key in result)) result[key] = issue.message;
  }
  return result;
}

/** Validates a request body. On failure answers 422 with the message and the field errors. */
export function parseBody<T>(schema: ZodType<T>, body: unknown, message: string): T {
  const parsed = schema.safeParse(body);
  if (!parsed.success)
    throw HttpError.unprocessable(message, fieldErrors(parsed.error.issues));
  return parsed.data;
}

const OBJECT_ID = /^[a-f\d]{24}$/i;

/** Mongo ids from the URL are checked before they reach a query. */
export function isObjectId(value: string): boolean {
  return OBJECT_ID.test(value);
}
