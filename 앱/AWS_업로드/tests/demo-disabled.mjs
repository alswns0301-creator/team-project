import assert from "node:assert/strict";
process.env.NODE_ENV = "production";
process.env.DEMO_MODE = "false";
process.env.DEMO_AUTH_ENABLED = "false";
process.env.AI_DEMO_MODE = "false";
process.env.PROVIDER_MODE = "unconfigured";
process.env.DB_PASSWORD = "local-test-only";
const { createApp } = await import("../dist/api/apps/api/src/app.js");
const { provider } =
  await import("../dist/api/apps/api/src/providers/index.js");
const { pool } = await import("../dist/api/apps/api/src/database/db.js");
const server = createApp().listen(0, "127.0.0.1");
await new Promise((resolve) => server.once("listening", resolve));
const base = `http://127.0.0.1:${server.address().port}`;
try {
  const runtime = await (await fetch(base + "/api/runtime-config")).json();
  assert.equal(runtime.data.demoMode, false);
  for (const route of [
    "/auth/demo-login",
    "/verifications/identity/demo",
    "/verifications/neighborhood/demo",
    "/verifications/license/demo",
  ]) {
    const response = await fetch(base + "/api" + route, {
      method: "POST",
      headers: { "X-Geuncha-Request": "1", "Content-Type": "application/json" },
      body: "{}",
    });
    assert.equal(response.status, 404, route);
    assert.equal((await response.json()).error.code, "DEMO_DISABLED");
  }
  await assert.rejects(provider.verify("identity"), {
    code: "PROVIDER_UNCONFIGURED",
  });
  await assert.rejects(provider.charge("test", 100), {
    code: "PROVIDER_UNCONFIGURED",
  });
  await assert.rejects(provider.refund("test", 100), {
    code: "PROVIDER_UNCONFIGURED",
  });
  console.log("Real mode rejects every demo bypass and mock payment.");
} finally {
  server.closeAllConnections();
  await new Promise((resolve) => server.close(resolve));
  await pool.end();
}
