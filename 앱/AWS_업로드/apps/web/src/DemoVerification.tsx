import { api } from "./api";
import { Form, Notice, useApp } from "./components";

export function DemoVerification({
  kind,
  label,
  onComplete,
}: {
  kind: "identity" | "neighborhood" | "license";
  label: string;
  onComplete?: () => void;
}) {
  const { runtime, setUser, refresh, notify } = useApp();
  if (!runtime.demoMode) return null;

  return (
    <>
      <Notice>
        테스트용 예시 정보를 저장하고 계속할 수 있어. 실제 인증은 진행하지 않아.
      </Notice>
      <Form
        submit={label}
        onSubmit={async () => {
          await api(`/verifications/${kind}/demo`, "POST");
          setUser(await api("/auth/me"));
          refresh();
          notify("테스트 인증 정보를 저장했어.");
          onComplete?.();
        }}
      />
    </>
  );
}
