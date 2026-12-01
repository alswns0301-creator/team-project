import assert from "node:assert/strict";
process.env.NODE_ENV = "production";
process.env.DEMO_MODE = "true";
process.env.PROVIDER_MODE = "unconfigured";
process.env.DEMO_AUTH_ENABLED = "false";
process.env.AI_DEMO_MODE = "false";
process.env.DB_PASSWORD = "local-test-only";
const { provider } =
  await import("../dist/api/apps/api/src/providers/index.js");
const { testModeEnabled, aiDemoEnabled, phoneDemoEnabled } =
  await import("../dist/api/apps/api/src/config.js");
assert.equal(provider.mode, "demo");
assert.equal(testModeEnabled, true);
assert.equal(aiDemoEnabled, true);
assert.equal(phoneDemoEnabled, true);
assert.equal((await provider.verify("identity")).status, "success");
assert.match((await provider.charge("test-booking", 100)).reference, /^demo-/);
assert.match((await provider.refund("test-booking", 100)).reference, /^demo-/);
console.log(
  "Production demo mode works without real authentication or payment providers.",
);
