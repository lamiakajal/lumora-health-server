import { describe, expect, it } from "vitest";
import { z } from "zod";
import { HttpError } from "./http-error.js";
import { fieldErrors, isObjectId, parseBody } from "./validate.js";

const schema = z.object({
  email: z.string().email("Enter a valid email"),
  age: z.number(),
});

describe("parseBody", () => {
  it("returns parsed data", () => {
    expect(parseBody(schema, { email: "a@b.co", age: 3 }, "Bad")).toEqual({
      email: "a@b.co",
      age: 3,
    });
  });

  it("throws a 422 with field messages", () => {
    try {
      parseBody(schema, { email: "nope", age: 3 }, "Check the form");
      expect.unreachable();
    } catch (error) {
      expect(error).toBeInstanceOf(HttpError);
      const failure = error as HttpError;
      expect(failure.status).toBe(422);
      expect(failure.message).toBe("Check the form");
      expect(failure.fields).toEqual({ email: "Enter a valid email" });
    }
  });

  it("treats a missing body as invalid", () => {
    expect(() => parseBody(schema, undefined, "Bad")).toThrowError("Bad");
  });
});

describe("fieldErrors", () => {
  it("keeps the first message per field and files stray issues under form", () => {
    expect(
      fieldErrors([
        { path: ["email"], message: "first" },
        { path: ["email"], message: "second" },
        { path: [], message: "general" },
      ]),
    ).toEqual({ email: "first", form: "general" });
  });
});

describe("isObjectId", () => {
  it("accepts 24 hex characters only", () => {
    expect(isObjectId("65f1c0a2b3d4e5f607182930")).toBe(true);
    expect(isObjectId("65f1c0a2b3d4e5f60718293")).toBe(false);
    expect(isObjectId("not-an-id")).toBe(false);
    expect(isObjectId("65f1c0a2b3d4e5f60718293g")).toBe(false);
  });
});
