import { existsSync, rmSync } from "node:fs";
import { spawn } from "node:child_process";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createFixtureApiServer } from "./fixture-api.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const frontendDir = resolve(here, "../../..");
const apiPort = Number(process.env.E2E_API_PORT || 18080);
const nextPort = Number(process.env.E2E_NEXT_PORT || 3100);
const apiOrigin = `http://127.0.0.1:${apiPort}`;
const baseUrl = `http://127.0.0.1:${nextPort}`;
const distDir = ".next-e2e";
const distDirPath = resolve(frontendDir, distDir);

const apiServer = createFixtureApiServer();
await new Promise((resolveListen, rejectListen) => {
  apiServer.once("error", rejectListen);
  apiServer.listen(apiPort, "127.0.0.1", resolveListen);
});

const nextBin = resolve(frontendDir, "node_modules/next/dist/bin/next");
const sharedEnv = {
  ...process.env,
  NODE_ENV: "production",
  HOSTNAME: "127.0.0.1",
  NEXT_DIST_DIR: distDir,
  API_INTERNAL_URL: apiOrigin,
  NEXT_PUBLIC_API_URL: apiOrigin,
};

if (!process.argv.includes("--reuse-build") || !existsSync(resolve(distDirPath, "BUILD_ID"))) {
  rmSync(distDirPath, { recursive: true, force: true });
  const buildExit = await new Promise((resolveBuild) => {
    const buildProc = spawn(process.execPath, [nextBin, "build"], {
      cwd: frontendDir,
      stdio: "inherit",
      shell: false,
      env: sharedEnv,
    });
    buildProc.on("exit", (code) => resolveBuild(code ?? 1));
  });
  if (buildExit !== 0) {
    await new Promise((resolveClose) => apiServer.close(() => resolveClose()));
    process.exit(buildExit);
  }
}

const nextProc = spawn(
  process.execPath,
  [nextBin, "start", "-p", String(nextPort), "-H", "127.0.0.1"],
  {
    cwd: frontendDir,
    stdio: "pipe",
    shell: false,
    env: sharedEnv,
  }
);

nextProc.stderr.on("data", (chunk) => {
  process.stderr.write(chunk);
});

let ready = false;
for (let attempt = 0; attempt < 90; attempt += 1) {
  try {
    const res = await fetch(`${baseUrl}/`);
    if (res.status >= 200 && res.status < 500) {
      ready = true;
      break;
    }
  } catch {
    // Wait for Next.js port bind
  }
  await new Promise((r) => setTimeout(r, 400));
}

if (!ready) {
  nextProc.kill("SIGTERM");
  await new Promise((resolveClose) => apiServer.close(() => resolveClose()));
  console.error(`Timed out waiting for Next.js on ${baseUrl}`);
  process.exit(1);
}

const pwArgs = process.argv.slice(2).filter((a) => a !== "--reuse-build");
const pwBin = resolve(frontendDir, "node_modules/@playwright/test/cli.js");
const pwProc = spawn(process.execPath, [pwBin, "test", ...pwArgs], {
  cwd: frontendDir,
  stdio: "inherit",
  shell: false,
  env: {
    ...process.env,
    PLAYWRIGHT_BASE_URL: baseUrl,
  },
});

const exitCode = await new Promise((resolveExit) => {
  pwProc.on("exit", (code) => resolveExit(code ?? 1));
});

try {
  nextProc.kill("SIGTERM");
} catch {
  // ignore
}
await new Promise((resolveClose) => apiServer.close(() => resolveClose()));
rmSync(distDirPath, { recursive: true, force: true });
process.exit(exitCode);
