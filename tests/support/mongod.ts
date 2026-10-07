/**
 * A throwaway mongod for resolver tests.
 *
 * Call setTestEnv() before importing any app module: config.ts throws on missing
 * variables and dotenv never overrides what is already set, so a real .env
 * cannot leak in. Then call useThrowawayMongod() at the top level of the test
 * file; it starts mongod before the tests, waits for the indexes of the models
 * imported by then, and removes mongod afterwards.
 */
import { after, before } from "node:test";
import { execFileSync, spawn, type ChildProcess } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import mongoose from "mongoose";

/**
 * A port the OS reports free. Test files run in parallel, each with its own
 * mongod, so a random pick could hand two of them one port. Asked synchronously
 * because setTestEnv() must set MONGO_URI before any app module is imported.
 */
function freePort(): number {
  const output = execFileSync(process.execPath, [
    "-e",
    "const s = require('node:net').createServer().listen(0, '127.0.0.1', () => { console.log(s.address().port); s.close(); });",
  ]);
  return Number(output.toString().trim());
}

const PORT = freePort();

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function setTestEnv(extra: Record<string, string> = {}) {
  Object.assign(process.env, {
    MONGO_URI: `mongodb://127.0.0.1:${PORT}/test`,
    GOOGLE_CLIENT_ID: "test",
    GOOGLE_CLIENT_SECRET: "test",
    JWT_SECRET: "test",
    MAILERSEND_API_KEY: "test",
    NODE_ENV: "test",
    IMAGEKIT_PUBLIC_KEY: "test",
    IMAGEKIT_PRIVATE_KEY: "test",
    IMAGEKIT_URL_ENDPOINT: "https://ik.invalid/test",
    RECAPTCHA_V3_SECRET: "test",
    PLACE_SUGGESTION_REVIEW_SECRET: "test-review-secret",
    GOOGLE_PLACES_API_KEY: "test-google-places-key",
    ADMIN_EMAIL: "admin@test.invalid",
    ...extra,
  });
}

export function useThrowawayMongod() {
  let mongod: ChildProcess;
  let dbPath: string;

  before(async () => {
    dbPath = mkdtempSync(path.join(tmpdir(), "coffemap-test-mongo-"));
    mongod = spawn(
      "mongod",
      ["--dbpath", dbPath, "--port", String(PORT), "--bind_ip", "127.0.0.1"],
      { stdio: "ignore" },
    );
    // A mongod that can't bind the port exits at once; connecting then would reach
    // whatever else listens there, so fail loudly instead.
    let exitCode: number | null = null;
    mongod.once("exit", (code) => {
      exitCode = code ?? -1;
    });
    for (let attempt = 0; ; attempt++) {
      if (exitCode !== null) {
        throw new Error(`mongod on port ${PORT} exited with code ${exitCode} before the tests connected`);
      }
      try {
        await mongoose.connect(process.env.MONGO_URI!, {
          serverSelectionTimeoutMS: 500,
        });
        break;
      } catch (error) {
        if (attempt > 40) throw error;
        await sleep(250);
      }
    }
    const { pid } = await mongoose.connection.db!.admin().serverStatus();
    if (pid !== mongod.pid) {
      throw new Error(`the tests reached another mongod (pid ${pid}) on port ${PORT}, not their own (pid ${mongod.pid})`);
    }
    // autoIndex builds the schemas' indexes in the background; a test that counts
    // on a unique index would otherwise race it on a busy machine.
    await Promise.all(Object.values(mongoose.models).map((model) => model.init()));
  });

  after(async () => {
    await mongoose.disconnect();
    mongod.kill("SIGKILL");
    rmSync(dbPath, { recursive: true, force: true });
  });
}
