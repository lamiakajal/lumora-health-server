import cors from "cors";
import express from "express";
import helmet from "helmet";
import { rateLimit } from "express-rate-limit";
import { toNodeHandler } from "better-auth/node";
import { pinoHttp } from "pino-http";
import { auth } from "./auth/server.js";
import type { Env } from "./config/env.js";
import { createLogger } from "./lib/logger.js";
import { errorHandler } from "./middleware/error-handler.js";
import { noStore } from "./middleware/no-store.js";
import { requireTrustedOrigin } from "./middleware/trusted-origin.js";
import { notFound } from "./middleware/not-found.js";
import { adminRouter } from "./routes/admin.js";
import { availabilityRouter } from "./routes/availability.js";
import { bookingsRouter } from "./routes/bookings.js";
import { cronRouter } from "./routes/cron.js";
import { healthRouter } from "./routes/health.js";
import { providerRouter } from "./routes/provider.js";

export function createApp(env: Env) {
  const app = express();

  // The API sits behind Vercel's proxy, so trust one hop for client IPs.
  app.set("trust proxy", 1);
  app.disable("x-powered-by");

  if (env.NODE_ENV !== "test") {
    app.use(pinoHttp({ logger: createLogger() }));
  }

  app.use(helmet());
  // A single string origin is echoed back for every caller, so check against a list instead.
  const allowedOrigins = [env.CLIENT_URL.replace(/\/$/, "")];
  app.use(
    cors({
      origin: (origin, callback) =>
        callback(null, !origin || allowedOrigins.includes(origin)),
      credentials: true,
      methods: ["GET", "POST", "PATCH", "PUT", "DELETE"],
    }),
  );
  app.use(
    rateLimit({
      windowMs: 15 * 60 * 1000,
      limit: 300,
      standardHeaders: "draft-7",
      legacyHeaders: false,
    }),
  );
  app.use("/api", requireTrustedOrigin(allowedOrigins));

  // Better Auth reads the raw body itself, so it has to be mounted before express.json.
  app.all("/api/auth/*splat", toNodeHandler(auth));

  app.use(express.json({ limit: "100kb" }));

  app.use("/api", noStore);
  app.use("/api/health", healthRouter);
  app.use("/api/availability", availabilityRouter);
  app.use("/api/bookings", bookingsRouter);
  app.use("/api/provider", providerRouter);
  app.use("/api/admin", adminRouter);
  app.use("/api/cron", cronRouter);

  app.use(notFound);
  app.use(errorHandler);

  return app;
}
