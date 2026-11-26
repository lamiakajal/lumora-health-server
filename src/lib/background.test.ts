import express from "express";
import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";

const waitUntil = vi.hoisted(() => vi.fn());
vi.mock("@vercel/functions", () => ({ waitUntil }));

const { afterResponse } = await import("./background.js");

beforeEach(() => waitUntil.mockClear());

describe("afterResponse", () => {
  it("runs the task only after the response has been sent", async () => {
    const order: string[] = [];
    const app = express();
    app.get("/", (_req, res) => {
      afterResponse(res, async () => void order.push("task"));
      order.push("handler");
      res.json({ ok: true });
    });

    await request(app).get("/");
    await vi.waitFor(() => expect(order).toEqual(["handler", "task"]));
  });

  it("keeps the serverless function alive until the task is done", async () => {
    const app = express();
    app.get("/", (_req, res) => {
      afterResponse(res, async () => undefined);
      res.json({ ok: true });
    });

    await request(app).get("/");
    expect(waitUntil).toHaveBeenCalledTimes(1);
    const registered = waitUntil.mock.calls[0]![0] as Promise<void>;
    await expect(registered).resolves.toBeUndefined();
  });

  it("does not let a failing task break anything", async () => {
    const app = express();
    app.get("/", (_req, res) => {
      afterResponse(res, async () => {
        throw new Error("mail server down");
      });
      res.json({ ok: true });
    });

    const res = await request(app).get("/");
    expect(res.status).toBe(200);
    const registered = waitUntil.mock.calls[0]![0] as Promise<void>;
    await expect(registered).resolves.toBeUndefined();
  });
});
