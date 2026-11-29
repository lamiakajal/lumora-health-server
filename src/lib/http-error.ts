/** An error that carries the status code the API should answer with. */
export class HttpError extends Error {
  constructor(
    public readonly status: number,
    message: string,
    public readonly details?: unknown,
    /** Per-field messages for forms, keyed by field name. */
    public readonly fields?: Record<string, string>,
  ) {
    super(message);
    this.name = "HttpError";
  }

  static badRequest(message: string, details?: unknown) {
    return new HttpError(400, message, details);
  }
  static unauthorized(message = "Sign in to continue") {
    return new HttpError(401, message);
  }
  static forbidden(message = "You do not have access to this") {
    return new HttpError(403, message);
  }
  static notFound(message = "Not found") {
    return new HttpError(404, message);
  }
  static unprocessable(message: string, fields?: Record<string, string>) {
    return new HttpError(422, message, undefined, fields);
  }
  static conflict(message: string) {
    return new HttpError(409, message);
  }
}
