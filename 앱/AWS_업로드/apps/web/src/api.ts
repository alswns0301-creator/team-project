export class ApiError extends Error {
  constructor(
    message: string,
    public code: string,
    public status: number,
    public fields: Record<string, string[]> = {},
  ) {
    super(message);
  }
}
const validationHelp: Record<string, string> = {
  loginId: "아이디 형식을 확인해 줘.",
  password: "비밀번호 길이를 확인해 줘.",
  nickname: "닉네임을 1~40자로 입력해 줘.",
  phone: "휴대전화 번호를 숫자로 입력해 줘.",
  email: "이메일 주소를 확인해 줘.",
  startsAt: "대여 시작 날짜와 시간을 확인해 줘.",
  endsAt: "반납 날짜와 시간을 확인해 줘.",
  paymentMethodId: "등록한 결제수단을 다시 선택해 줘.",
  odometerKm: "계기판에 표시된 주행거리를 숫자로 입력해 줘.",
  photos: "필요한 사진이 모두 올라갔는지 확인해 줘.",
  rating: "별점을 1~5점 중에서 선택해 줘.",
  note: "확인 메모를 500자 이내로 입력해 줘.",
  title: "제목을 입력하고 길이를 확인해 줘.",
  content: "내용을 입력하고 길이를 확인해 줘.",
};
function responseError(
  status: number,
  error?: {
    code?: string;
    message?: string;
    fields?: Record<string, string[]>;
  },
) {
  if (status === 429)
    return "짧은 시간에 요청이 많았어. 잠시 기다렸다가 다시 시도해 줘.";
  if (error?.code === "KEY_REUSED")
    return "이전 요청이 이미 접수됐을 수 있어. 내역에서 처리 결과를 먼저 확인해 줘.";
  if (status === 401 && !error?.message)
    return "로그인이 필요해. 로그인한 뒤 다시 시도해 줘.";
  if (error?.code === "VALIDATION") {
    const guidance = Object.keys(error.fields ?? {}).flatMap((field) =>
      Object.hasOwn(validationHelp, field) ? [validationHelp[field]] : [],
    );
    return (
      [...new Set(guidance)].join(" ") ||
      "입력한 값과 필수 항목을 확인한 뒤 다시 시도해 줘."
    );
  }
  if (
    error?.code !== "INTERNAL" &&
    error?.message &&
    /[가-힣]/.test(error.message)
  )
    return error.message;
  if (status >= 500)
    return "서버가 요청을 처리하지 못했어. 잠시 뒤 다시 시도해 줘.";
  return "요청을 처리하지 못했어. 선택한 항목을 확인하고 다시 시도해 줘.";
}
export async function api<T = any>(
  path: string,
  method = "GET",
  body?: unknown,
  extraHeaders: Record<string, string> = {},
): Promise<T> {
  const headers: Record<string, string> = {
    "X-Geuncha-Request": "1",
    ...extraHeaders,
  };
  if (body && !(body instanceof FormData))
    headers["Content-Type"] = "application/json";
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 20000);
  try {
    const response = await fetch(`/api${path}`, {
      signal: controller.signal,
      method,
      credentials: "same-origin",
      headers,
      body:
        body instanceof FormData
          ? body
          : body === undefined
            ? undefined
            : JSON.stringify(body),
    });
    const result = await response.json().catch(() => null);
    if (!response.ok)
      throw new ApiError(
        responseError(response.status, result?.error),
        result?.error?.code ?? "UNKNOWN",
        response.status,
        result?.error?.fields,
      );
    if (!result)
      throw new ApiError(
        "서버 응답을 읽을 수 없어. 잠시 뒤 다시 시도해 줘.",
        "INVALID_RESPONSE",
        response.status,
      );
    return result.data as T;
  } catch (error) {
    if (controller.signal.aborted) {
      throw new Error(
        "응답이 늦어졌어. 연결을 확인하고 현재 화면에서 다시 시도해 줘. 예약이나 결제는 내 예약에서 처리 결과를 먼저 확인해 줘.",
      );
    }
    if (error instanceof ApiError) throw error;
    throw new Error(
      "서버에 연결할 수 없어. 인터넷 연결을 확인하고 다시 시도해 줘.",
    );
  } finally {
    clearTimeout(timer);
  }
}
export async function withMinimumWait<T>(
  request: Promise<T>,
  milliseconds: number,
) {
  if (milliseconds <= 0) return request;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const [result] = await Promise.all([
      request,
      new Promise<void>((resolve) => {
        timer = setTimeout(resolve, milliseconds);
      }),
    ]);
    return result;
  } finally {
    clearTimeout(timer);
  }
}
export const aiMinimumWait = 5000;
export const money = (value: number = 0) =>
  new Intl.NumberFormat("ko-KR", {
    style: "currency",
    currency: "KRW",
    maximumFractionDigits: 0,
  }).format(value);
export const time = (value: string, includeYear = false) =>
  new Intl.DateTimeFormat("ko-KR", {
    timeZone: "Asia/Seoul",
    year: includeYear ? "numeric" : undefined,
    month: "long",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(value));
export const stateLabels: Record<string, string> = {
  REQUESTED: "호스트 확인 중",
  APPROVED: "승인 · 결제 대기",
  CONFIRMED: "예약 확정",
  IN_USE: "이용 중",
  RETURNED: "반납 완료",
  SETTLEMENT_PENDING: "정산 대기",
  COMPLETED: "이용 완료",
  REJECTED: "예약 거절",
  CANCELLED: "예약 취소",
  EXPIRED: "기한 만료",
  draft: "등록 준비 중",
  published: "예약 가능",
  hidden: "비공개",
  deleted: "삭제됨",
};
