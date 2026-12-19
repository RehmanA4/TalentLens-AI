import { existsSync } from "node:fs";
import { spawn } from "node:child_process";
import { createServer } from "node:net";
import { fileURLToPath } from "node:url";

const localEnv = fileURLToPath(new URL("../.env", import.meta.url));
if (existsSync(localEnv)) process.loadEnvFile(localEnv);
if (!process.env.DATABASE_URL || !process.env.AUTH_SECRET) {
  console.error("Configure DATABASE_URL and AUTH_SECRET in the local .env before launching.");
  process.exit(1);
}

const [mode = "demo", portArgument = "3000", runtime = "dev"] = process.argv.slice(2);
const port = Number(portArgument);
if (!["demo", "rehearsal"].includes(mode) || !["dev", "start"].includes(runtime) || !/^\d+$/.test(portArgument) || port < 1024 || port > 65535) {
  console.error("Usage: npm run local -- <demo|rehearsal> <port> [dev|start]");
  process.exit(1);
}

const hostname = "127.0.0.1";
const origin = `http://${hostname}:${port}`;
try {
  await new Promise((resolve, reject) => {
    const probe = createServer();
    probe.once("error", reject);
    probe.listen(port, hostname, () => probe.close(resolve));
  });
} catch (error) {
  console.error(error.code === "EADDRINUSE"
    ? `Port ${port} is occupied. Run the local command with a free port.`
    : `Could not bind ${origin}. Check local networking permissions.`);
  process.exit(1);
}

const demo = mode === "demo";
const child = spawn(process.execPath, [
  fileURLToPath(new URL("../node_modules/next/dist/bin/next", import.meta.url)),
  runtime, "--hostname", hostname, "--port", String(port),
], {
  stdio: "inherit",
  env: {
    ...process.env,
    APP_ORIGIN: origin,
    APP_DATA_MODE: demo ? "synthetic_demo" : "synthetic_rehearsal",
    ...(demo && { AI_PROVIDER: "fixture", GEMINI_API_KEY: "", OPENAI_COMPATIBLE_API_KEY: "" }),
  },
});
console.log(`Open ${origin} for the ${demo ? "synthetic demo" : "private rehearsal"}.`);
child.on("error", () => { console.error("Next.js could not start."); process.exitCode = 1; });
child.on("exit", (code) => { process.exitCode = code ?? 1; });
