import { createApp } from "./app.js";
import { getEnv } from "./config/env.js";
import { createLogger } from "./lib/logger.js";

const env = getEnv();
const log = createLogger();

createApp(env).listen(env.PORT, () => {
  log.info(`Lumora Health API listening on port ${env.PORT}`);
});
