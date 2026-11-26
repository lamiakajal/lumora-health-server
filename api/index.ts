// Vercel entry point. Every request to the project is rewritten to this function (see
// vercel.json), and Express then routes it by its original path.
import { createApp } from "../src/app.js";
import { getEnv } from "../src/config/env.js";

export default createApp(getEnv());
