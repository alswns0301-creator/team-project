import { useRef, useState } from "react";
import type { User, Vehicle } from "../../../../packages/contracts";
import { api, ApiError, time } from "../api";
import { NeighborhoodSearch } from "../NeighborhoodSearch";
import { DemoVerification } from "../DemoVerification";
import {
  Button,
  Card,
  Form,
  Input,
  Intro,
  Notice,
  Select,
  useApp,
  useData,
  Load,
  Menu,
} from "../components";
const requiredConsents = [
  ["privacy", "개인정보 수집·이용"],
  ["thirdParty", "개인정보 제3자 제공"],
  ["locationTerms", "위치정보 이용약관"],
  ["locationCollection", "위치정보 수집·이용"],
];
const optionalConsents = [
  ["marketingApp", "앱 혜택 알림"],
  ["marketingSms", "문자 혜택 알림"],
  ["marketingEmail", "이메일 혜택 알림"],
];
export function AuthPage({ screen }: { screen: number }) {
  const { go, user, setUser, notify, params, runtime } = useApp();
  const [role, setRole] = useState("guest"),
    [choices, setChoices] = useState<Record<string, boolean>>({
      privacy: false,
      thirdParty: false,
      locationTerms: false,
      locationCollection: false,
      marketingApp: false,
      marketingSms: false,
      marketingEmail: false,
    });
  const [consentId, setConsentId] = useState(
      sessionStorage.getItem("consentId") ?? "",
    ),
    [challenge, setChallenge] = useState<any>(null),
    [verified, setVerified] = useState(false),
    [available, setAvailable] = useState(""),
    [message, setMessage] = useState(""),
    [busy, setBusy] = useState(false),
    [recovery, setRecovery] = useState(false);
  const phoneCheck = useRef(0);
  const loginIdCheck = useRef(0);
  const verification = useData<any[]>(
    screen === 7 && user ? "/me/verifications" : null,
  );
  const bookingVehicleId = params.get("vehicle");
  const bookingStart = params.get("startsAt");
  const bookingEnd = params.get("endsAt");
  const pendingBooking = Boolean(
    params.get("resumeBooking") === "1" && bookingVehicleId &&
    bookingStart && bookingEnd &&
    Date.parse(bookingEnd) > Date.parse(bookingStart),
  );
  const bookingVehicle = useData<Vehicle>(
    screen === 3 && pendingBooking ? `/vehicles/${bookingVehicleId}` : null,
  );
  function finishSignIn(account: User) {
    go(account.activeRole === "host" ? 25 : pendingBooking ? 15 : 8, {
      resumeBooking: null,
      verificationReturn: null,
    });
  }
  function finishVerification(account: User) {
    if (params.get("verificationReturn") === "16") {
      go(16, { verificationReturn: null, resumeBooking: null });
      return;
    }
    finishSignIn(account);
  }
  const fail = (e: unknown) => setMessage((e as Error).message);
  const signingUp = params.get("signup") === "1";
  const acceptedRequired = requiredConsents.every(([key]) => choices[key]);
  if (screen === 0)
    return (
      <>
        <Intro
          title="안전한 차량 공유의 시작"
          description="필수 약관 4개를 확인해 주세요. 혜택 알림은 원할 때만 선택하면 돼요."
        />
        <Card>
          <label className="check">
            <input
              type="checkbox"
              checked={acceptedRequired}
              onChange={(e) =>
                setChoices({
                  ...choices,
                  ...Object.fromEntries(
                    requiredConsents.map(([key]) => [key, e.target.checked]),
                  ),
                })
              }
            />
            필수 약관 모두 동의
          </label>
          {[
            ...requiredConsents.map(([key, label]) => [key, `${label} (필수)`]),
            ...optionalConsents.map(([key, label]) => [key, `${label} (선택)`]),
          ].map(([key, label]) => (
            <details key={key}>
              <summary>
                <label className="check">
                  <input
                    type="checkbox"
                    checked={choices[key]}
                    onChange={(e) =>
                      setChoices({ ...choices, [key]: e.target.checked })
                    }
                  />
                  {label}
                </label>
                <span>내용 보기</span>
              </summary>
              <p>
                근차 개발용 약관 안내: {label}의 동의 여부와 버전을 저장합니다.
                실제 운영 약관은 출시 전에 확정해야 합니다. 선택 항목은 동의하지
                않아도 이용할 수 있습니다.
              </p>
            </details>
          ))}
        </Card>
        <Notice>위치 권한은 주변 차량을 찾을 때 별도로 요청합니다.</Notice>
        <Form
          submit={signingUp ? "동의하고 가입 정보 입력" : "동의하고 홈 둘러보기"}
          onSubmit={async () => {
            if (!acceptedRequired)
              throw new Error("필수 약관 4개에 모두 동의해 줘.");
            const value = await api("/consents", "POST", {
              version: "2026-11-14",
              choices,
            });
            setConsentId(value.id);
            sessionStorage.setItem("consentId", value.id);
            go(signingUp ? 4 : 1, { signup: null });
          }}
        />
      </>
    );
  if (screen === 2)
    return (
      <>
        <Intro
          title="어떤 방식으로 이용하시나요?"
          description="나중에 다른 역할도 추가할 수 있어요."
        />
        <div role="radiogroup" aria-label="이용 방식">
          {[
            ["guest", "차량을 빌리고 싶어요", "주변 차량을 찾고 예약해요"],
            ["host", "내 차를 공유하고 싶어요", "차량을 등록하고 수익을 확인해요"],
          ].map(([value, title, desc]) => (
            <label className={`role-card ${role === value ? "selected" : ""}`} key={value}>
              <input
                type="radio"
                name="signupRole"
                value={value}
                aria-label={title}
                checked={role === value}
                onChange={() => setRole(value)}
              />
              <span>
                <strong>{title}</strong>
                <small>{desc}</small>
              </span>
            </label>
          ))}
        </div>
        <Form
          submit="선택하고 계속"
          onSubmit={async () => {
            sessionStorage.setItem("signupRole", role);
            if (user) {
              await api("/me/roles", "POST", { role });
              setUser(await api("/me/active-role", "PATCH", { role }));
              go(role === "host" ? 25 : 8);
            } else go(0, { signup: 1 });
          }}
        />
      </>
    );
  if (screen === 3)
    return (
      <>
        <Intro
          title="근차 로그인"
        />
        {pendingBooking && (
          <Load resource={bookingVehicle}>
            {(vehicle) => (
              <Card>
                <h2>{vehicle.name}</h2>
                <p>{time(bookingStart!, true)}부터 {time(bookingEnd!, true)}까지</p>
                <p className="muted">로그인하면 이 예약의 예상 요금 화면으로 돌아와요.</p>
              </Card>
            )}
          </Load>
        )}
        <Form
          submit="로그인"
          onSubmit={async (d) => {
            const logged = await api<User>("/auth/login", "POST", d);
            setUser(logged);
            finishSignIn(logged);
          }}
        >
          <Input label="아이디" name="loginId" autoComplete="username" />
          <Input
            label="비밀번호"
            name="password"
            type="password"
            autoComplete="current-password"
          />
        </Form>
        <Menu
          label="아이디 · 비밀번호 찾기"
          onClick={() => setRecovery(!recovery)}
        />
        {recovery && <Recovery />}
        <Menu label="처음 오셨나요? 회원가입" onClick={() => go(2)} />
        {runtime.demoMode ? (
          <>
            <p className="divider">회원가입 없이 체험</p>
            <Notice>
              차량을 빌리거나 내 차를 등록해 볼 수 있어. 예약과 결제는 모의로 진행돼.
            </Notice>
            {(["guest", "host"] as const).map((role) => (
              <Form
                key={role}
                submit={
                  role === "host"
                    ? "차량 공유 체험 시작"
                    : "차량 대여 체험 시작"
                }
                onSubmit={async () => {
                  setUser(await api("/auth/demo-login", "POST", { role }));
                  notify(
                    "새 체험 계정으로 시작했어.",
                  );
                  if (role === "host") go(25, { resumeBooking: null });
                  else go(5);
                }}
              />
            ))}
          </>
        ) : (
          <Button
            secondary
            onClick={() => void api("/auth/kakao/start").catch(fail)}
          >
            카카오로 계속하기
          </Button>
        )}
        {message && <Notice>{message}</Notice>}
        <Menu label="로그인 없이 차량 둘러보기" onClick={() => go(1, { resumeBooking: null })} />
      </>
    );
  if (screen === 4)
    return (
      <>
        <Intro
          title="계정을 만들어요"
          description="아이디와 휴대폰으로 안전하게 시작해요."
        />
        {!consentId && (
          <Notice>
            가입 전 약관 동의가 필요합니다.{" "}
            <button onClick={() => go(0, { signup: 1 })}>약관 확인</button>
          </Notice>
        )}
        <Form
          submit="회원가입 완료"
          onSubmit={async (d) => {
            if (!consentId) throw new Error("먼저 약관 확인을 눌러 동의해 줘.");
            if (d.password !== d.confirmPassword)
              throw new Error("비밀번호가 일치하지 않습니다.");
            if (!verified || challenge?.phone !== d.phone)
              throw new Error("현재 입력한 휴대폰 번호로 인증을 완료해 주세요.");
            try {
              setUser(
                await api("/auth/signup", "POST", {
                  loginId: d.loginId,
                  password: d.password,
                  nickname: d.nickname,
                  phone: d.phone,
                  role: sessionStorage.getItem("signupRole") || "guest",
                  challengeId: challenge.id,
                  consentId,
                }),
              );
            } catch (error) {
              if (error instanceof ApiError && error.code === "CONSENT_REQUIRED") {
                sessionStorage.removeItem("consentId");
                setConsentId("");
              }
              throw error;
            }
            sessionStorage.removeItem("consentId");
            setConsentId("");
            go(5);
          }}
        >
          <Input
            label="아이디 (영문·숫자 6~20자)"
            name="loginId"
            autoComplete="username"
            onValueChange={() => {
              loginIdCheck.current++;
              setAvailable("");
              setMessage("");
            }}
          />
          <Button
            secondary
            onClick={() => {
              const input =
                document.querySelector<HTMLInputElement>("[name=loginId]");
              const request = ++loginIdCheck.current;
              setAvailable("");
              setMessage("");
              void api(
                `/auth/login-id-availability?loginId=${encodeURIComponent(input?.value ?? "")}`,
              )
                .then((r) => {
                  if (request !== loginIdCheck.current) return;
                  setAvailable(
                    r.available
                      ? "사용 가능한 아이디입니다."
                      : "이미 사용 중인 아이디입니다.",
                  );
                })
                .catch((error) => {
                  if (request === loginIdCheck.current) fail(error);
                });
            }}
          >
            중복 확인
          </Button>
          {available && <p role="status">{available}</p>}
          <Input label="닉네임" name="nickname" />
          <Input
            label="비밀번호 (8자 이상)"
            name="password"
            type="password"
            autoComplete="new-password"
          />
          <Input
            label="비밀번호 확인"
            name="confirmPassword"
            type="password"
            autoComplete="new-password"
          />
          <Input
            label="휴대폰 번호 (숫자만)"
            name="phone"
            type="tel"
            autoComplete="tel-national"
            onValueChange={() => {
              phoneCheck.current++;
              setChallenge(null);
              setVerified(false);
              setMessage("");
            }}
          />
          <Button
            secondary
            onClick={() => {
              const phone =
                document.querySelector<HTMLInputElement>("[name=phone]")?.value;
              const request = ++phoneCheck.current;
              setChallenge(null);
              setVerified(false);
              setMessage("");
              void api("/auth/phone-challenges", "POST", { phone })
                .then((result) => {
                  if (request === phoneCheck.current)
                    setChallenge({ ...result, phone });
                })
                .catch((error) => {
                  if (request === phoneCheck.current) fail(error);
                });
            }}
          >
            인증번호 받기
          </Button>
          {challenge && (
            <>
              <Notice>
                {challenge.developmentCode
                  ? `테스트 인증번호 ${challenge.developmentCode} (5분 이내 사용)`
                  : "문자로 받은 인증번호를 입력해 주세요. · 5분 이내"}
              </Notice>
              <Input label="인증번호 6자리" name="code" autoComplete="one-time-code" />
              <Button
                secondary
                onClick={() => {
                  const code =
                    document.querySelector<HTMLInputElement>(
                      "[name=code]",
                    )?.value;
                  const request = phoneCheck.current;
                  void api(
                    `/auth/phone-challenges/${challenge.id}/verify`,
                    "POST",
                    { code },
                  )
                    .then(() => {
                      if (request !== phoneCheck.current) return;
                      setVerified(true);
                      setMessage("휴대폰 인증 완료");
                    })
                    .catch((error) => {
                      if (request === phoneCheck.current) fail(error);
                    });
                }}
              >
                인증 확인
              </Button>
            </>
          )}
          {message && <Notice>{message}</Notice>}
        </Form>
      </>
    );
  if (!user)
    return (
      <>
        <Intro title="먼저 로그인해 주세요" />
        <Button onClick={() => go(3)}>로그인</Button>
      </>
    );
  if (screen === 5)
    return (
      <>
        <Intro
          title="본인 확인을 진행해 주세요"
          description="가입이 완료됐어요. 예약에 필요한 확인 3가지 중 첫 번째예요."
        />
        <Notice>
          {runtime.demoMode
            ? "테스트 모드에서는 PASS 앱이나 문자 인증 없이 다음 단계로 진행할 수 있어."
            : "본인 확인은 인증 공급자 연결이 필요해."}
        </Notice>
        <DemoVerification
          kind="identity"
          label="테스트 본인 인증하고 계속"
          onComplete={() => go(6)}
        />
        {!runtime.demoMode && (
          <Form
            submit="본인 확인 시작"
            onSubmit={async (d) => {
              await api("/verifications/identity", "POST", d);
              notify("개발 모드 본인 확인을 저장했습니다.");
              go(6);
            }}
          >
            <Select name="method" label="확인 방법" options={["PASS", "SMS"]} />
          </Form>
        )}
      </>
    );
  if (screen === 6)
    return (
      <>
        <Intro
          title="내 동네를 확인해요"
          description="두 번째는 동네 확인이에요. 주소를 검색하거나 현재 위치로 확인해 주세요."
        />
        <NeighborhoodSearch onVerified={() => go(7)} />
        {message && <Notice>{message}</Notice>}
      </>
    );
  return (
    <>
      <Intro
        title="운전면허 정보를 입력해요"
        description="마지막은 운전면허 확인이에요. 면허번호 원문은 저장하지 않아요."
      />
      <DemoVerification
        kind="license"
        label="테스트 면허로 계속"
        onComplete={() => finishVerification(user)}
      />
      <Load resource={verification}>
        {(list) =>
          list.some((v: any) => v.kind === "license") ? (
            <Notice>
              등록된 면허가 있습니다. 새 정보를 제출하면 검증 결과를 갱신합니다.
            </Notice>
          ) : null
        }
      </Load>
      <Form
        submit="면허 정보 확인"
        onSubmit={async (d) => {
          await api("/verifications/license", "POST", d);
          notify("개발 모드 면허 확인을 저장했습니다.");
          finishVerification(user);
        }}
      >
        <Select
          label="면허 종류"
          name="type"
          options={["1종 보통", "2종 보통"]}
        />
        <Input label="면허번호" name="number" placeholder="12-34-567890-12" />
        <Input label="발급일" name="issuedOn" type="date" />
        <Input label="유효기간" name="expiresOn" type="date" />
      </Form>
      <Notice>
        개발 검증입니다. 실제 면허 진위 확인은 공급자 연동 후 가능합니다.
      </Notice>
    </>
  );
}
function Recovery() {
  const [challenge, setChallenge] = useState<any>(null),
    [result, setResult] = useState("");
  return (
    <Card>
      <Form
        submit="인증번호 요청"
        onSubmit={async (d) =>
          setChallenge(await api("/auth/phone-challenges", "POST", d))
        }
      >
        <Input label="가입 휴대폰 번호" name="phone" type="tel" />
      </Form>
      {challenge && (
        <>
          <Notice>개발 인증번호: {challenge.developmentCode}</Notice>
          <Form
            submit="계정 확인"
            onSubmit={async (d) => {
              await api(
                `/auth/phone-challenges/${challenge.id}/verify`,
                "POST",
                { code: d.code },
              );
              const value = await api("/auth/recovery", "POST", {
                challengeId: challenge.id,
                action: d.action,
                newPassword: d.newPassword || undefined,
              });
              setResult(
                value.loginId
                  ? `아이디: ${value.loginId}`
                  : "요청을 처리했습니다. 비밀번호를 변경했다면 다시 로그인해 주세요.",
              );
            }}
          >
            <Input label="인증번호" name="code" />
            <label className="field">
              <span>찾기 종류</span>
              <select name="action">
                <option value="loginId">아이디 찾기</option>
                <option value="password">비밀번호 재설정</option>
              </select>
            </label>
            <Input
              label="새 비밀번호 (재설정 시)"
              name="newPassword"
              type="password"
              required={false}
            />
          </Form>
        </>
      )}
      {result && <Notice>{result}</Notice>}
    </Card>
  );
}
