// Boots the compiled server with throwaway settings and checks that it answers.
// Unit tests run through a bundler that hides ESM and CommonJS import problems, so this
// is the check that proves the real build starts.
//   npm run smoke
import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";

const port = 4100 + Math.floor(Math.random() * 500);
const server = spawn("node", ["dist/server.js"], {
  env: {
    ...process.env,
    PORT: String(port),
    CLIENT_URL: "http://localhost:3000",
    MONGODB_URI: "mongodb://127.0.0.1:1/smoke",
    BETTER_AUTH_SECRET: randomBytes(32).toString("base64"),
    BETTER_AUTH_URL: "http://localhost:3000",
  },
  stdio: ["ignore", "pipe", "pipe"],
});

let output = "";
server.stdout.on("data", (chunk) => (output += chunk));
server.stderr.on("data", (chunk) => (output += chunk));

async function waitForHealth() {
  for (let attempt = 0; attempt < 40; attempt++) {
    if (server.exitCode !== null) break;
    try {
      const res = await fetch(`http://127.0.0.1:${port}/api/health`);
      if (res.ok) return await res.json();
    } catch {
      // not listening yet
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error(`Server did not become healthy.\n${output}`);
}

try {
  const body = await waitForHealth();
  if (body.status !== "ok")
    throw new Error(`Unexpected health answer: ${JSON.stringify(body)}`);
  console.log("Smoke test passed: the built server starts and answers /api/health.");
} catch (error) {
  console.error(String(error));
  process.exitCode = 1;
} finally {
  server.kill();
}
