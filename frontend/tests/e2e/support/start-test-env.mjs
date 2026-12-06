import { existsSync } from "node:fs";
import { spawn } from "node:child_process";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createFixtureApiServer } from "./fixture-api.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const frontendDir = resolve(here, "../../..");
const apiPort = Number(process.env.E2E_API_PORT || 18080);
const nextPort = Number(process.env.E2E_NEXT_PORT || 3100);
const apiOrigin = `http://127.0.0.1:${apiPort}`;

const apiServer = createFixtureApiServer();

await new Promise((resolveListen, rejectListen) => {
  apiServer.once("error", rejectListen);
  apiServer.listen(apiPort, "127.0.0.1", resolveListen);
});

const nextBin = resolve(frontendDir, "node_modules/next/dist/bin/next");
const hasBuild = existsSync(resolve(frontendDir, ".next/BUILD_ID"));
const mode = hasBuild ? "start" : "dev";

const nextProc = spawn(
  process.execPath,
  [nextBin, mode, "-p", String(nextPort), "-H", "127.0.0.1"],
  {
    cwd: frontendDir,
    stdio: "inherit",
    shell: false,
    env: {
      ...process.env,
      HOSTNAME: "127.0.0.1",
      API_INTERNAL_URL: apiOrigin,
      NEXT_PUBLIC_API_URL: apiOrigin,
    },
  }
);

function shutdown(code = 0) {
  if (!nextProc.killed) {
    nextProc.kill("SIGTERM");
  }
  apiServer.close(() => {
    process.exit(code);
  });
}

process.on("SIGINT", () => shutdown(0));
process.on("SIGTERM", () => shutdown(0));
nextProc.on("exit", (code) => shutdown(code ?? 0));
