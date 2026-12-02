import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, test, mock } from "node:test";
import { promisify } from "node:util";
import { execFile } from "node:child_process";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { createDemoStore } from "./demo-store.mjs";

process.env.NODE_ENV = "test";
process.env.DEMO_MODE = "true";
process.env.PROVIDER_MODE = "unconfigured";
process.env.DB_PASSWORD = "local-test-only";
process.env.SERVE_WEB = "true";
process.env.AI_DEMO_MODE = "false";
process.env.AI_PROVIDER = "unconfigured";
process.env.UPLOAD_DIR = path.resolve("../../.runtime/demo-tests/uploads");
const { pool, dateSql } =
  await import("../dist/api/apps/api/src/database/db.js");
const { hashToken, hashPassword } =
  await import("../dist/api/apps/api/src/lib/crypto.js");
const { prepareDemoData } =
  await import("../dist/api/apps/api/src/database/demo.js");
const { createApp } = await import("../dist/api/apps/api/src/app.js");
const { photoAngles } = await import("../dist/api/packages/contracts/index.js");
const { config } = await import("../dist/api/apps/api/src/config.js");
const { exteriorGrade } = await import("../dist/api/apps/api/src/providers/bedrock.js");
const store = createDemoStore();
// 드라이버의 백그라운드 연결도 종료한 뒤 테스트 연결로 교체해.
await pool.end();
mock.method(pool, "query", store.query);
mock.method(pool, "getConnection", store.getConnection);
const hostToken = "a".repeat(64),
  guestToken = "b".repeat(64);
const hostId = randomUUID(),
  guestId = randomUUID();
let server, base, vehicleId, bookingId, methodId, uploadedFileId;
const startsAt = new Date(Date.now() + 5 * 60000).toISOString();
const endsAt = new Date(Date.now() + 86400000 + 5 * 60000).toISOString();

async function request(
  route,
  {
    method = "GET",
    body,
    token = guestToken,
    expected = 200,
    headers = {},
  } = {},
) {
  const response = await fetch(base + "/api" + route, {
    method,
    headers: {
      "X-Geuncha-Request": "1",
      ...(token ? { Cookie: `geuncha_session=${token}` } : {}),
      ...(body && !(body instanceof FormData)
        ? { "Content-Type": "application/json" }
        : {}),
      ...headers,
    },
    body:
      body instanceof FormData
        ? body
        : body === undefined
          ? undefined
          : JSON.stringify(body),
  });
  const json = await response.json();
  assert.equal(
    response.status,
    expected,
    `${method} ${route}: ${JSON.stringify(json)}`,
  );
  return { response, value: json.data, error: json.error };
}
before(async () => {
  const password_hash = await hashPassword("Test1234!");
  for (const [id, token, role, phone] of [
    [hostId, hostToken, "host", "01099990001"],
    [guestId, guestToken, "guest", "01099990002"],
  ]) {
    store.add("users", {
      id,
      login_id: "test" + role,
      nickname: "테스트 " + role,
      phone,
      password_hash,
      active_role: role,
    });
    for (const item of ["host", "guest"])
      store.add("user_roles", { user_id: id, role: item });
    store.add("sessions", {
      token_hash: hashToken(token),
      user_id: id,
      expires_at: dateSql(new Date(Date.now() + 86400000)),
    });
  }
  server = createApp().listen(0, "127.0.0.1");
  await new Promise((resolve) => server.once("listening", resolve));
  base = `http://127.0.0.1:${server.address().port}`;
  config.APP_ORIGIN = base;
});
after(async () => {
  server?.closeAllConnections();
  if (server) await new Promise((resolve) => server.close(resolve));
  mock.restoreAll();
});

test("테스트 설정을 화면에 공개하고 실제 업체 연결 없이 시작해", async () => {
  const { value } = await request("/runtime-config", { token: null });
  assert.deepEqual(value, {
    demoMode: true,
    aiDemoMode: true,
    phoneDemoMode: true,
  });
  assert.equal((await request("/health")).value.providerMode, "demo");
  assert.equal(
    (await request("/auth/kakao/start", { token: null })).value.mode,
    "demo",
  );
});

test("보험 예시 상품이 없는 새 설치에서도 상품을 준비해", async () => {
  await prepareDemoData();
  await prepareDemoData();
  assert.equal(store.tables.insurance_products.length, 2);
  assert.equal((await request("/insurance-products")).value.length, 2);
});

test("테스트 로그인은 새 계정을 만들고 실제 로그인 쿠키를 발급해", async () => {
  const first = await request("/auth/demo-login", {
    method: "POST",
    body: { role: "guest" },
    token: null,
    expected: 201,
  });
  const second = await request("/auth/demo-login", {
    method: "POST",
    body: { role: "host" },
    token: null,
    expected: 201,
  });
  assert.notEqual(first.value.id, second.value.id);
  const cookie = first.response.headers
    .get("set-cookie")
    .split(";")[0]
    .split("=")[1];
  assert.equal(
    (await request("/auth/me", { token: cookie })).value.id,
    first.value.id,
  );
  assert.equal(first.value.passwordHash, undefined);
});

test("회원가입의 전화번호 확인도 테스트 번호로 진행돼", async () => {
  const challenge = (
    await request("/auth/phone-challenges", {
      method: "POST",
      body: { phone: "01099990003" },
      token: null,
      expected: 201,
    })
  ).value;
  assert.match(challenge.developmentCode, /^\d{6}$/);
  await request(`/auth/phone-challenges/${challenge.id}/verify`, {
    method: "POST",
    body: { code: "000000" },
    token: null,
    expected: 400,
  });
  await request(`/auth/phone-challenges/${challenge.id}/verify`, {
    method: "POST",
    body: { code: challenge.developmentCode },
    token: null,
  });
  const consent = (
    await request("/consents", {
      method: "POST",
      token: null,
      expected: 201,
      body: {
        version: "2026-11-14",
        choices: {
          privacy: true,
          thirdParty: true,
          locationTerms: true,
          locationCollection: true,
          marketingApp: false,
          marketingSms: false,
          marketingEmail: false,
        },
      },
    })
  ).value;
  const account = (
    await request("/auth/signup", {
      method: "POST",
      expected: 201,
      token: null,
      body: {
        loginId: "signupdemo",
        password: "Test1234!",
        nickname: "가입 테스트",
        phone: "01099990003",
        role: "guest",
        challengeId: challenge.id,
        consentId: consent.id,
      },
    })
  ).value;
  assert.equal(account.loginId, "signupdemo");
  await request("/auth/login", {
    method: "POST",
    body: { loginId: "signupdemo", password: "Test1234!" },
    token: null,
  });
});

test("로그인 없이 테스트 인증을 호출하면 막아", async () => {
  await request("/verifications/identity/demo", {
    method: "POST",
    token: null,
    expected: 401,
  });
});

test("PASS와 동네와 면허를 실제 업체 없이 테스트 완료해", async () => {
  await request("/verifications/identity", {
    method: "POST",
    body: { method: "PASS" },
  });
  for (const kind of ["identity", "neighborhood", "license"]) {
    const { value } = await request(`/verifications/${kind}/demo`, {
      method: "POST",
    });
    assert.equal(value.mode, "demo");
    assert.equal(value.status, "success");
  }
  assert.equal((await request("/me/verifications")).value.length, 3);
  assert.equal(
    (await request("/me/license")).value.maskedNumber,
    "테스트 면허",
  );
  assert.match((await request("/me/address")).value.baseAddress, /테스트/);
});

test("테스트 결제수단을 등록하고 기본값을 저장해", async () => {
  const setup = (
    await request("/me/payment-method-setup", { method: "POST", expected: 201 })
  ).value;
  methodId = (
    await request("/me/payment-methods", {
      method: "POST",
      expected: 201,
      body: { setupId: setup.id, lastFour: "1234", isDefault: true },
    })
  ).value.id;
  const method = (await request("/me/payment-methods")).value[0];
  assert.equal(method.provider, "demo");
  assert.equal(method.lastFour, "1234");
});

test("이미지 업로드와 다운로드가 정상 동작해", async () => {
  const form = new FormData();
  const png = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl6Y1sAAAAASUVORK5CYII=",
    "base64",
  );
  form.append("purpose", "vehicle-photo");
  form.append("file", new Blob([png], { type: "image/png" }), "test.png");
  uploadedFileId = (
    await request("/uploads", {
      method: "POST",
      body: form,
      token: hostToken,
      expected: 201,
    })
  ).value.id;
  const response = await fetch(base + `/api/uploads/${uploadedFileId}`, {
    headers: { Cookie: `geuncha_session=${hostToken}` },
  });
  assert.equal(response.status, 200);
});

test("차량 등록부터 테스트 AI 분석과 차량 공개까지 진행돼", async () => {
  vehicleId = (
    await request("/host/vehicles", {
      token: hostToken,
      method: "POST",
      expected: 201,
      body: {
        name: "테스트 EV6",
        year: 2023,
        registrationPlate: "테스트가1234",
        area: "서울시 관악구",
      },
    })
  ).value.id;
  let vehicle = (
    await request(`/host/vehicles/${vehicleId}`, { token: hostToken })
  ).value;
  await request(`/host/vehicles/${vehicleId}/details`, {
    token: hostToken,
    method: "PATCH",
    body: {
      version: vehicle.version,
      pickupAddress: "테스트 인수 장소",
      pickupInstructions: "테스트 안내",
      description: "테스트 차량",
      options: [],
      latitude: 37.484,
      longitude: 126.929,
    },
  });
  vehicle = (await request(`/host/vehicles/${vehicleId}`, { token: hostToken }))
    .value;
  const photos = photoAngles.map((angle) => ({
    angle,
    uploadId: store.add("uploads", {
      id: randomUUID(),
      owner_id: hostId,
      purpose: "vehicle-photo",
      storage_key: store.tables.uploads.find((row) => row.id === uploadedFileId)
        .storage_key,
      mime: "image/png",
      size: 68,
    }).id,
  }));
  await request(`/host/vehicles/${vehicleId}/photos`, {
    token: hostToken,
    method: "PUT",
    body: { version: vehicle.version, photos },
  });
  let previousGrade;
  for (let attempt = 0; attempt < 4; attempt++) {
    const analysis = await request(`/host/vehicles/${vehicleId}/analysis`, {
      token: hostToken,
      method: "POST",
    });
    assert.notEqual(analysis.value.grade, previousGrade);
    assert.equal(analysis.value.mode, "demo");
    assert.equal(exteriorGrade(analysis.value.findings), analysis.value.grade);
    previousGrade = analysis.value.grade;
  }
  const saved = await request(`/host/vehicles/${vehicleId}/analysis`, {
    token: hostToken,
  });
  assert.equal(saved.value.grade, previousGrade);
  await request(`/host/vehicles/${vehicleId}/availability`, {
    token: hostToken,
    method: "PUT",
    body: {
      periods: [
        {
          startsAt: new Date(Date.now() - 86400000).toISOString(),
          endsAt: new Date(Date.now() + 365 * 86400000).toISOString(),
        },
      ],
    },
  });
  await request(`/host/vehicles/${vehicleId}/publish`, {
    token: hostToken,
    method: "POST",
  });
  assert.equal(
    store.tables.vehicles.find((row) => row.id === vehicleId)
      .verification_status,
    "demo",
  );
  assert.equal((await request("/vehicles")).value.items.length, 1);
  const unphotographed = store.add("vehicles", {
    id: randomUUID(),
    host_id: hostId,
    name: "사진 없는 차량",
    status: "published",
  });
  try {
    assert.equal((await request("/vehicles", { token: null })).value.total, 2);
    const photosOnly = (await request("/vehicles?photos=1", { token: null })).value;
    assert.equal(photosOnly.total, 1);
    assert.deepEqual(photosOnly.items.map((item) => item.id), [vehicleId]);
  } finally {
    unphotographed.deleted_at = new Date().toISOString();
  }
  // 예시 화면을 반복해서 봐도 실제 AI용 10회 제한에 막히지 않아야 해.
  for (let i = 0; i < 12; i++) {
    await request(`/host/vehicles/${vehicleId}/pricing-recommendation`, {
      token: hostToken,
    });
  }
});

test("인증과 결제수단을 갖춘 회원이 예약하고 중복 요청을 재사용해", async () => {
  const period = { vehicleId, startsAt, endsAt, insuranceId: "full" };
  const quote = (
    await request("/bookings/quote", { method: "POST", body: period })
  ).value;
  const options = {
    method: "POST",
    expected: 201,
    headers: { "Idempotency-Key": randomUUID() },
    body: { ...period, quoteTotal: quote.total, paymentMethodId: methodId },
  };
  bookingId = (await request("/bookings", options)).value.id;
  const requested = (await request(`/bookings/${bookingId}`)).value;
  assert.equal(requested.pickupAddress, undefined);
  assert.equal(requested.pickupInstructions, undefined);
  assert.equal((await request("/bookings", options)).value.id, bookingId);
  await request(`/me/payment-methods/${methodId}`, {
    method: "DELETE",
    expected: 409,
  });
});

test("호스트 승인과 모의 결제를 거쳐 예약이 확정돼", async () => {
  await request(`/host/bookings/${bookingId}/approve`, {
    method: "POST",
    token: hostToken,
  });
  await request(`/bookings/${bookingId}/pay`, { method: "POST" });
  await request(`/bookings/${bookingId}/pay`, { method: "POST" });
  assert.equal(
    (await request(`/bookings/${bookingId}`)).value.status,
    "CONFIRMED",
  );
  assert.equal(
    (await request(`/bookings/${bookingId}`)).value.pickupAddress,
    "테스트 인수 장소",
  );
  assert.equal(
    store.tables.payments.filter((row) => row.kind === "booking").length,
    1,
  );
  assert.match(store.tables.payments[0].provider_ref, /^demo-/);
});

test("채팅 전송과 읽음 처리를 저장해", async () => {
  await request(`/bookings/${bookingId}/messages`, {
    method: "POST",
    expected: 201,
    body: { clientMessageId: randomUUID(), content: "테스트 메시지" },
  });
  const messages = (await request(`/bookings/${bookingId}/messages`)).value;
  assert.equal(messages[0].content, "테스트 메시지");
  await request(`/bookings/${bookingId}/read`, {
    method: "POST",
    body: { seq: messages[0].seq },
  });
});

test("인수와 반납 점검 후 양측 확인과 추가 모의 결제로 정산돼", async () => {
  const storageKey = store.tables.uploads.find(
    (row) => row.id === uploadedFileId,
  ).storage_key;
  const photos = photoAngles.map((angle) => ({
    angle,
    uploadId: store.add("uploads", {
      id: randomUUID(),
      owner_id: guestId,
      purpose: "inspection",
      storage_key: storageKey,
      mime: "image/png",
      size: 68,
    }).id,
  }));
  await request(`/bookings/${bookingId}/inspections/pickup`, {
    method: "PUT",
    body: { odometerKm: 10000, photos, draft: false },
  });
  await request(`/bookings/${bookingId}/inspections/return`, {
    method: "PUT",
    body: { odometerKm: 10300, photos, draft: false },
  });
  await request(`/bookings/${bookingId}/comparison`);
  const settlement = () => request(`/bookings/${bookingId}/settlement`);
  assert.equal((await settlement()).value.guestDecision, null);
  const stream = await fetch(base + "/api/events", {
    headers: { Cookie: `geuncha_session=${hostToken}` },
    signal: AbortSignal.timeout(10000),
  });
  assert.equal(stream.status, 200);
  const reader = stream.body.getReader();
  try {
    for (const token of [guestToken, hostToken]) {
      await request(`/bookings/${bookingId}/comparison/acknowledgements`, {
        method: "POST",
        token,
        body: { decision: "confirmed", note: "테스트 확인" },
      });
      const state = (await settlement()).value;
      assert.equal(state.guestDecision, "confirmed");
      assert.equal(state.hostDecision, token === hostToken ? "confirmed" : null);
      assert.equal(state.status, token === hostToken ? "agreed" : "review");
    }
    assert.ok((await settlement()).value.balance > 0);
    await request(`/bookings/${bookingId}/settlement/pay`, { method: "POST" });
    const decoder = new TextDecoder();
    let events = "";
    while (!events.includes('"kind":"settlement-completed"')) {
      const { done, value } = await reader.read();
      if (done) break;
      events += decoder.decode(value, { stream: true });
    }
    const received = [...events.matchAll(/^data: (.*)$/gm)].map((match) =>
      JSON.parse(match[1]),
    );
    assert.deepEqual(
      received.map((event) => event.kind).sort(),
      ["guest-confirmed", "settlement-completed"],
    );
    assert.ok(received.every((event) => event.bookingId === bookingId));
  } finally {
    await reader.cancel();
  }
  assert.equal(
    (await request(`/bookings/${bookingId}`)).value.status,
    "COMPLETED",
  );
  await request(`/bookings/${bookingId}/reviews`, {
    method: "POST",
    expected: 201,
    body: { rating: 5, mannerRating: 5, tags: [], content: "테스트 후기" },
  });
  const ownReview = (await request(`/bookings/${bookingId}/reviews/me`)).value;
  assert.equal(ownReview.review.content, "테스트 후기");
  assert.equal(ownReview.viewerRole, "guest");
  assert.deepEqual((await request("/me/reputation", { token: hostToken })).value, {
    mannerTemperature: 36.5,
    rating: 5,
    reviewCount: 1,
  });
  assert.equal((await request("/me/reputation")).value.reviewCount, 0);
  const receivedReviews = (await request("/me/reviews", { token: hostToken })).value;
  assert.equal(receivedReviews.reviews[0].content, "테스트 후기");
  assert.equal(receivedReviews.reviews[0].vehicleName, "테스트 EV6");
  assert.equal(receivedReviews.hasMore, false);
  assert.deepEqual((await request("/me/reviews")).value.reviews, []);
  assert.equal(
    (await request(`/bookings/${bookingId}/comparison`)).value.bookingStatus,
    "COMPLETED",
  );
});

test("다른 예약의 결제 취소와 모의 환불도 진행돼", async () => {
  const period = {
    vehicleId,
    startsAt: new Date(Date.now() + 3 * 86400000).toISOString(),
    endsAt: new Date(Date.now() + 4 * 86400000).toISOString(),
    insuranceId: "standard",
  };
  const quote = (
    await request("/bookings/quote", { method: "POST", body: period })
  ).value;
  const id = (
    await request("/bookings", {
      method: "POST",
      expected: 201,
      headers: { "Idempotency-Key": randomUUID() },
      body: { ...period, quoteTotal: quote.total, paymentMethodId: methodId },
    })
  ).value.id;
  await request(`/host/bookings/${id}/approve`, {
    method: "POST",
    token: hostToken,
  });
  await request(`/bookings/${id}/pay`, { method: "POST" });
  await request(`/bookings/${id}/cancel`, { method: "POST" });
  assert.equal(
    (await request(`/bookings/${id}`)).value.refundStatus,
    "SUCCEEDED",
  );
});

test("문의 접수와 조회와 알림 설정이 작동해", async () => {
  const idempotencyKey = randomUUID();
  await request("/support/inquiries", {
    method: "POST",
    expected: 201,
    body: {
      idempotencyKey,
      category: "기타",
      title: "테스트 문의",
      content: "문의 접수 테스트",
      uploadIds: [],
    },
  });
  assert.equal((await request("/me/inquiries")).value[0].id, idempotencyKey);
  const cancel = `/me/inquiries/${idempotencyKey}/cancel`;
  await request(cancel, { method: "POST", token: hostToken, expected: 404 });
  await request(cancel, { method: "POST" });
  await request(cancel, { method: "POST" });
  assert.equal((await request("/me/inquiries")).value[0].status, "cancelled");
  const settings = {
    booking: true,
    chat: false,
    settlement: true,
    benefit: false,
  };
  await request("/me/notification-settings", { method: "PUT", body: settings });
  assert.deepEqual(
    (await request("/me/notification-settings")).value,
    settings,
  );
});

test("테스트 모드를 끄면 운영 환경에서 모의 인증과 결제가 차단돼", async () => {
  const { stdout } = await promisify(execFile)(
    process.execPath,
    ["tests/demo-disabled.mjs"],
    { timeout: 20000 },
  );
  assert.match(stdout, /Real mode rejects/);
});

test("AWS처럼 production 환경에서도 명시적으로 켠 테스트 모드가 동작해", async () => {
  const { stdout } = await promisify(execFile)(
    process.execPath,
    ["tests/demo-production.mjs"],
    { timeout: 20000 },
  );
  assert.match(stdout, /Production demo mode works/);
});

test("실제 브라우저에서 테스트 인증 버튼과 화면 목록 전체를 확인해", async (t) => {
  const { chromium } = await import("@playwright/test");
  const browser = await chromium.launch({ channel: "msedge", headless: true });
  const context = await browser.newContext();
  const page = await context.newPage();
  const reportScreens = process.env.REPORT_SCREENSHOTS === "1";
  const output = path.resolve("../../.runtime/demo-tests");
  async function captureReportScreen(name) {
    if (reportScreens) await page.screenshot({ path: path.join(output, name) });
  }
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("response", (response) => {
    if (
      response.url().startsWith(base + "/api/") &&
      response.status() >= 400 &&
      !(
        response.url().endsWith("/support/inquiries") &&
        response.status() === 400
      )
    )
      errors.push(`${response.status()} ${response.url()}`);
  });
  try {
    if (reportScreens) {
      await mkdir(output, { recursive: true });
      await page.setViewportSize({ width: 375, height: 800 });
      await page.goto(base + "/screens/04");
      await page
        .getByRole("heading", { name: "계정을 만들어요", exact: true })
        .waitFor();
      await captureReportScreen("report-01-signup.png");
    }
    await page.setViewportSize({ width: 375, height: 800 });
    await page.goto(base);
    await page.getByRole("heading", { name: "빌릴 차량을 찾아보세요" }).waitFor();
    await page.getByRole("button", { name: "차량 검색", exact: true }).click();
    await page.getByRole("button", { name: "사진 있는 차량" }).click();
    await page.waitForURL("**/screens/10?photos=1");
    await page.getByRole("button", { name: "차량 상세 보기", exact: true }).click();
    await page.getByRole("button", { name: "날짜와 예상 요금 확인" }).click();
    const scheduleCard = page.getByRole("heading", { name: "대여 가능 기간" }).locator("..");
    await scheduleCard.waitFor();
    assert.match(await scheduleCard.innerText(), /\d{4}년 .*부터 .*\d{4}년 .*까지/);
    await page.getByRole("button", { name: "예상 요금 확인", exact: true }).click();
    await page.getByRole("heading", { name: "결제 예정 금액", exact: true }).waitFor();
    const shownQuote = await page.locator(".total strong").innerText();
    const savedSelection = new URL(page.url()).searchParams;
    await page.getByRole("button", { name: "로그인하고 예약 계속" }).click();
    await page.getByText("로그인하면 이 예약의 예상 요금 화면으로 돌아와요.").waitFor();
    await page.getByLabel("아이디", { exact: true }).fill("testguest");
    await page.getByLabel("비밀번호", { exact: true }).fill("Test1234!");
    await page.getByRole("button", { name: "로그인", exact: true }).last().click();
    await page.waitForURL("**/screens/15?**");
    await page.getByRole("button", { name: "결제수단 선택", exact: true }).waitFor();
    for (const key of ["vehicle", "startsAt", "endsAt", "insuranceId"]) {
      assert.equal(new URL(page.url()).searchParams.get(key), savedSelection.get(key));
    }
    assert.equal(await page.locator(".total strong").innerText(), shownQuote);
    await context.clearCookies();
    await page.goto(base);
    await page.getByRole("button", { name: "회원가입 없이 체험하기" }).click();
    await page.getByRole("button", { name: "처음 오셨나요? 회원가입" }).click();
    await page.getByRole("button", { name: "선택하고 계속" }).click();
    const continueSignup = page.getByRole("button", { name: "동의하고 가입 정보 입력" });
    await continueSignup.click();
    await page.getByRole("alert").getByText("필수 약관 4개에 모두 동의해 줘.").waitFor();
    await page.getByRole("checkbox", { name: "필수 약관 모두 동의" }).check();
    assert.equal(await page.getByRole("checkbox", { name: "문자 혜택 알림 (선택)" }).isChecked(), false);
    await continueSignup.click();
    await page.waitForURL("**/screens/04");
    await page.getByRole("heading", { name: "계정을 만들어요" }).waitFor();
    await page.goto(base + "/screens/03");
    await page
      .getByRole("button", { name: "차량 대여 체험 시작", exact: true })
      .click();
    for (const label of [
      "테스트 본인 인증하고 계속",
      "테스트 동네로 계속",
      "테스트 면허로 계속",
    ]) {
      await page.getByRole("button", { name: label, exact: true }).click();
    }
    await page.waitForURL("**/screens/08");
    await context.addCookies([
      { name: "geuncha_session", value: guestToken, url: base },
    ]);
    await page.setViewportSize({ width: 375, height: 800 });
    await page.goto(base + "/screens/43");
    await page.getByLabel("제목", { exact: true }).fill("   ");
    await page
      .getByLabel("문의 내용", { exact: true })
      .fill("접수 후 취소 확인");
    await page
      .getByRole("button", { name: "문의 접수하기", exact: true })
      .click();
    const validation = page.getByRole("alert");
    await validation.getByText("제목을 입력하고 길이를 확인해 줘.").waitFor();
    assert.doesNotMatch(
      await validation.innerText(),
      /Too small|VALIDATION|title/,
    );
    assert.equal(
      await page.getByLabel("문의 내용", { exact: true }).inputValue(),
      "접수 후 취소 확인",
    );
    await page.getByLabel("제목", { exact: true }).fill("휴대폰 화면 문의");
    await page
      .getByRole("button", { name: "문의 접수하기", exact: true })
      .click();
    await page.waitForURL("**/screens/52");
    const inquiry = page
      .locator(".card")
      .filter({ hasText: "휴대폰 화면 문의" });
    page.once("dialog", (dialog) => void dialog.accept());
    await inquiry
      .getByRole("button", { name: "문의 취소", exact: true })
      .click();
    await inquiry.getByText("예약 · 취소됨", { exact: true }).waitFor();
    await captureReportScreen("report-04-inquiry.png");
    await page.goto(`${base}/screens/22?booking=${bookingId}`);
    await page.locator(".comparison-photos img").first().waitFor();
    assert.equal(await page.getByText("AI 분석 중", { exact: true }).count(), 0);
    const rerun = page.waitForResponse((response) =>
      response.url().includes(`/bookings/${bookingId}/comparison`) &&
      response.request().method() === "POST",
    );
    await page.getByRole("button", { name: "AI 비교 다시 하기" }).click();
    assert.equal((await rerun).status(), 200);
    await page.locator(".comparison-photos img").first().waitFor();
    assert.equal(await page.locator(".comparison-photos img").count(), 16);
    assert.doesNotMatch(
      await page.locator(".comparison-photos").innerText(),
      /앞면|왼쪽 앞 모서리/,
    );
    await page.goto(`${base}/screens/23?booking=${bookingId}`);
    await page.getByText("최종 정산을 마쳤어.", { exact: true }).waitFor();
    if (reportScreens) {
      await captureReportScreen("report-03-settlement.png");
    }
    await page.getByRole("button", { name: "홈으로 가기" }).click();
    await page.waitForURL("**/screens/08");
    if (reportScreens) {
      const reservation = new URLSearchParams({
        vehicle: vehicleId,
        startsAt,
        endsAt,
      });
      await page.goto(`${base}/screens/16?${reservation}`);
      await page
        .getByRole("heading", { name: "결제 예정 금액", exact: true })
        .waitFor();
      await page
        .getByRole("button", { name: "호스트에게 예약 요청", exact: true })
        .scrollIntoViewIfNeeded();
      await captureReportScreen("report-02-reservation.png");
    }
    await page.goto(`${base}/screens/24?booking=${bookingId}`);
    await page
      .getByRole("heading", { name: "이미 후기를 작성했어", exact: true })
      .waitFor();
    assert.equal(
      await page
        .getByRole("button", { name: "평가 등록하기", exact: true })
        .count(),
      0,
    );
    await context.addCookies([
      { name: "geuncha_session", value: hostToken, url: base },
    ]);
    await page.goto(`${base}/screens/47`);
    await page.getByText("매너온도 기준", { exact: true }).click();
    await page.getByText(/가입 시 36.5°C/).waitFor();
    assert.equal(await page.getByText("테스트 후기", { exact: true }).count(), 0);
    const reviewsButton = page.getByRole("button", { name: "받은 후기 보기", exact: true });
    await reviewsButton.waitFor();
    assert.ok(await reviewsButton.evaluate((button) =>
      button.classList.contains("button") &&
      button.previousElementSibling?.textContent.includes("이용 모드"),
    ));
    await reviewsButton.click();
    await page.waitForURL("**/screens/54");
    await page.getByRole("heading", { name: "받은 후기", exact: true }).waitFor();
    await page.getByRole("heading", { name: "테스트 EV6", exact: true }).waitFor();
    await page.getByText("테스트 후기", { exact: true }).waitFor();
    await captureReportScreen("report-05-received-reviews.png");
    await page.getByRole("button", { name: "뒤로가기", exact: true }).click();
    await page.waitForURL("**/screens/47");
    await context.addCookies([
      { name: "geuncha_session", value: guestToken, url: base },
    ]);
    await page.goto(`${base}/screens/37`);
    await page.getByRole("button", { name: "받은 후기 보기" }).click();
    await page.waitForURL("**/screens/54");
    await page.getByText("받은 후기가 아직 없어요.", { exact: true }).waitFor();
    await page.getByRole("button", { name: "마이페이지로 돌아가기", exact: true }).click();
    await page.waitForURL("**/screens/37");
    await context.addCookies([
      { name: "geuncha_session", value: hostToken, url: base },
    ]);
    await page.goto(`${base}/screens/30?vehicle=${vehicleId}`);
    const picker = page.getByLabel("픽업 위치 지도");
    await picker.locator(".leaflet-interactive").waitFor();
    await picker.click({ position: { x: 100, y: 105 } });
    assert.equal(await page.getByLabel("픽업 주소 또는 장소 이름").inputValue(), "지도에서 선택한 픽업 위치");
    await page.getByRole("button", { name: "세부 정보 저장", exact: true }).click();
    await page.waitForURL("**/screens/27?vehicle=*");
    await page.goto(`${base}/screens/32?vehicle=${vehicleId}`);
    const badge = page.locator(".grade-badge");
    await badge.waitFor();
    const previous = await badge.innerText();
    assert.equal(await page.getByLabel("시연용 등급").count(), 0);
    const start = Date.now();
    await page.getByRole("button", { name: "AI 분석 다시 요청" }).click();
    await page.getByText("AI 분석 중", { exact: true }).waitFor();
    await badge.waitFor();
    assert.ok(Date.now() - start >= 4900);
    const grade = await badge.innerText();
    assert.notEqual(grade, previous);
    if (grade !== "A") await page.locator(".comparison-photos img").first().waitFor();
    const host = store.tables.users.find((row) => row.id === hostId);
    host.nickname = "프로필 이름이 길어도 서로 겹치지 않는 회원";
    host.avatar_id = store.add("uploads", {
      id: randomUUID(),
      owner_id: hostId,
      purpose: "profile",
      storage_key: store.tables.uploads.find((row) => row.id === uploadedFileId)
        .storage_key,
      mime: "image/png",
      size: 68,
    }).id;
    for (const width of [320, 375, 480, 1280]) {
      await page.setViewportSize({ width, height: 800 });
      await page.goto(base + "/screens/47");
      await page.locator(".profile-head h1").waitFor();
      await page.getByText("★ 5.0 / 5 · 후기 1개", { exact: true }).waitFor();
      await page
        .locator(".topbar img.avatar")
        .evaluate((image) => image.decode());
      const layout = await page.locator(".topbar").evaluate((header) => {
        const box = (selector) => {
          const rect = header.querySelector(selector).getBoundingClientRect();
          return {
            left: rect.left,
            right: rect.right,
            top: rect.top,
            bottom: rect.bottom,
          };
        };
        return {
          brand: box(".brand"),
          avatar: box(".avatar"),
          name: box(".profile-name"),
          profile: box(".profile-button"),
          right: header.getBoundingClientRect().right,
        };
      });
      assert.ok(
        layout.brand.right <= layout.profile.left,
        `profile overlaps brand at ${width}`,
      );
      assert.ok(
        layout.avatar.right <= layout.name.left,
        `avatar overlaps name at ${width}`,
      );
      assert.ok(
        layout.profile.right <= layout.right,
        `profile outside header at ${width}`,
      );
      assert.equal(await page.getByLabel("테스트 모드 안내").count(), 0);
    }
    const manifest = JSON.parse(
      await readFile("apps/web/src/data/screen-manifest.json", "utf8"),
    );
    const checked = [];
    for (const { number } of manifest) {
      const query = new URLSearchParams({
        vehicle: vehicleId,
        booking: bookingId,
        startsAt,
        endsAt,
      });
      await page.goto(
        `${base}/screens/${String(number).padStart(2, "0")}?${query}`,
      );
      assert.equal(await page.getByLabel("테스트 모드 안내").count(), 0);
      await page
        .locator("main h1, main h2")
        .first()
        .waitFor({ state: "visible", timeout: 10000 });
      await page.waitForFunction(
        () => !document.querySelector("main .skeleton"),
        undefined,
        { timeout: 10000 },
      );
      assert.equal(
        new URL(page.url()).pathname,
        `/screens/${String(number).padStart(2, "0")}`,
        `screen ${number} redirected`,
      );
      checked.push({
        screen: number,
        title: await page.locator("main h1, main h2").first().innerText(),
      });
      if (number === 22)
        assert.equal(
          await page
            .getByRole("button", { name: "차량 상태 확인 저장", exact: true })
            .count(),
          0,
        );
      assert.equal(
        await page
          .getByText("페이지를 찾을 수 없어요", { exact: true })
          .count(),
        0,
        `screen ${number}`,
      );
    }
    await mkdir(output, { recursive: true });
    await writeFile(
      path.join(output, "screen-checks.json"),
      JSON.stringify(checked, null, 2),
      "utf8",
    );
    await page.screenshot({
      path: path.join(output, "demo-screen.png"),
      fullPage: true,
    });
    assert.deepEqual(errors, []);
  } catch (error) {
    console.error("BROWSER_BODY", await page.locator("main").innerText());
    console.error("BROWSER_ERRORS", JSON.stringify(errors));
    throw error;
  } finally {
    await context.close();
    await browser.close();
  }
});
