import { CalendarInput } from "./CalendarInput";
import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
  type FormEvent,
} from "react";
import type { User, Vehicle } from "../../../packages/contracts";
import { api, money, withMinimumWait } from "./api";
export type Data = Record<string, any>;
export interface RuntimeSettings {
  demoMode: boolean;
  aiDemoMode: boolean;
  phoneDemoMode: boolean;
}
export interface AppContextType {
  runtime: RuntimeSettings;
  user: User | null;
  setUser: (user: User | null) => void;
  go: (screen: number, params?: Record<string, string | number | null>) => void;
  params: URLSearchParams;
  refresh: () => void;
  revision: number;
  notify: (message: string) => void;
}
export const AppContext = createContext<AppContextType>(null!);
export const useApp = () => useContext(AppContext);
export function useData<T = Data>(endpoint: string | null, minimumWait = 0) {
  const { revision } = useApp();
  const [data, setData] = useState<T | null>(null),
    [error, setError] = useState(""),
    [loading, setLoading] = useState(Boolean(endpoint));
  useEffect(() => {
    let current = true;
    setData(null);
    setError("");
    if (!endpoint) {
      setLoading(false);
      return;
    }
    setLoading(true);
    withMinimumWait(api<T>(endpoint), minimumWait)
      .then((value) => {
        if (current) setData(value);
      })
      .catch((e) => {
        if (current) setError(e.message);
      })
      .finally(() => {
        if (current) setLoading(false);
      });
    return () => {
      current = false;
    };
  }, [endpoint, minimumWait, revision]);
  return { data, error, loading };
}
export function Load<T>({
  resource,
  children,
  ai = false,
}: {
  resource: { data: T | null; error: string; loading: boolean };
  children: (data: T) => ReactNode;
  ai?: boolean;
}) {
  const { refresh } = useApp();
  if (resource.loading && ai)
    return <AIWaiting />;
  if (resource.loading)
    return (
      <div className="skeleton" role="status">
        불러오는 중…
      </div>
    );
  if (resource.error)
    return (
      <div className="notice error" role="alert">
        {resource.error}
        <button onClick={refresh}>다시 시도</button>
      </div>
    );
  return resource.data != null ? <>{children(resource.data)}</> : null;
}
export function AIWaiting() {
  return (
    <div className="ai-waiting" role="status" aria-live="polite">
      <span className="ai-orbit" aria-hidden="true"><i /><i /><i /></span>
      <strong>AI 분석 중</strong>
      <p>사진을 살펴보고 있어요. 잠시만 기다려 주세요.</p>
    </div>
  );
}
export function Card({
  children,
  className = "",
}: {
  children: ReactNode;
  className?: string;
}) {
  return <section className={`card ${className}`}>{children}</section>;
}
export function Intro({
  title,
  description,
}: {
  title: string;
  description?: string;
}) {
  return (
    <div className="intro">
      <h1>{title}</h1>
      {description && <p>{description}</p>}
    </div>
  );
}
export function Button({
  children,
  onClick,
  secondary = false,
  disabled = false,
  type = "button",
}: {
  children: ReactNode;
  onClick?: () => void;
  secondary?: boolean;
  disabled?: boolean;
  type?: "button" | "submit";
}) {
  return (
    <button
      type={type}
      className={secondary ? "button secondary" : "button"}
      disabled={disabled}
      onClick={onClick}
    >
      {children}
    </button>
  );
}
export function Form({
  children,
  onSubmit,
  submit = "저장하기",
  initialError = "",
  disabled = false,
}: {
  children?: ReactNode;
  onSubmit: (
    data: Record<string, string>,
    form: HTMLFormElement,
  ) => Promise<void>;
  submit?: string;
  initialError?: string;
  disabled?: boolean;
}) {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(initialError);
  async function handle(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || disabled) return;
    const form = event.currentTarget;
    setBusy(true);
    setError("");
    try {
      await onSubmit(
        Object.fromEntries(new FormData(form).entries()) as Record<
          string,
          string
        >,
        form,
      );
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : "요청을 처리하지 못했어. 다시 시도해 줘.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <form onSubmit={handle}>
      {children}
      {error && (
        <p className="notice error" role="alert">
          {error}
        </p>
      )}
      <Button type="submit" disabled={busy || disabled}>
        {busy ? "처리 중…" : submit}
      </Button>
    </form>
  );
}
export function Input({
  label,
  name,
  type = "text",
  value,
  required = true,
  min,
  max,
  placeholder,
  autoComplete,
  onValueChange,
}: {
  label: string;
  name: string;
  type?: string;
  value?: string | number;
  required?: boolean;
  min?: string | number;
  max?: string | number;
  placeholder?: string;
  autoComplete?: string;
  onValueChange?: (value: string) => void;
}) {
  if (type === "datetime-local")
    return (
      <div className="field">
        <span>{label}</span>
        <CalendarInput
          name={name}
          value={String(value ?? "")}
          required={required}
        />
      </div>
    );
  return (
    <label className="field">
      <span>{label}</span>
      {
        <input
          name={name}
          type={type}
          defaultValue={value}
          required={required}
          min={min}
          max={max}
          step={type === "number" ? "any" : undefined}
          placeholder={placeholder}
          autoComplete={autoComplete}
          onChange={(event) => onValueChange?.(event.currentTarget.value)}
        />
      }
    </label>
  );
}
export function Select({
  label,
  name,
  options,
  value,
  emptyLabel = "",
}: {
  label: string;
  name: string;
  options: string[];
  value?: string;
  emptyLabel?: string;
}) {
  return (
    <label className="field">
      <span>{label}</span>
      <select name={name} defaultValue={value}>
        {options.map((option) => (
          <option key={option} value={option}>{option || emptyLabel}</option>
        ))}
      </select>
    </label>
  );
}
export function Textarea({
  label,
  name,
  value,
  required = false,
  maxLength = 3000,
}: {
  label: string;
  name: string;
  value?: string;
  required?: boolean;
  maxLength?: number;
}) {
  return (
    <label className="field">
      <span>{label}</span>
      <textarea
        name={name}
        defaultValue={value}
        required={required}
        maxLength={maxLength}
        rows={4}
      />
    </label>
  );
}
export function Notice({ children }: { children: ReactNode }) {
  return <aside className="notice">{children}</aside>;
}
export function Row({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="row">
      <span>{label}</span>
      <strong>{value}</strong>
    </div>
  );
}
export function Menu({
  label,
  detail,
  onClick,
}: {
  label: string;
  detail?: string;
  onClick: () => void;
}) {
  return (
    <button className="menu" onClick={onClick}>
      <span>
        {label}
        {detail && <small>{detail}</small>}
      </span>
    </button>
  );
}
export function VehicleCard({
  vehicle,
  host = false,
  eager = false,
}: {
  vehicle: Vehicle;
  host?: boolean;
  eager?: boolean;
}) {
  const { go } = useApp();
  return (
    <article className="vehicle-card">
      <div className="vehicle-copy">
        <div className="vehicle-card-summary">
          <div>
            <h2>{vehicle.name}</h2>
            <ul className="vehicle-specs">
              <li>{vehicle.year}년식</li>
              <li>{vehicle.fuel}</li>
              <li>{vehicle.bodyType}</li>
              <li>{vehicle.seats}인승</li>
            </ul>
            <small>
              {vehicle.reviewCount ? `평점 ${Number(vehicle.rating).toFixed(1)}. ` : ""}
              {vehicle.grade ? `외관 ${vehicle.grade} 등급. ` : ""}
              {host ? vehicle.status : vehicle.area}
              {!vehicle.photos?.[0] && " · 사진 없음"}
            </small>
          </div>
          {vehicle.photos?.[0] && (
            <img
              className="vehicle-thumbnail"
              src={vehicle.photos[0].url}
              alt={`${vehicle.name} 외관`}
              loading={eager ? "eager" : "lazy"}
            />
          )}
        </div>
        <div className="vehicle-card-actions">
          <div className="vehicle-price">
            <span>하루 </span>
            <strong>{money(vehicle.dailyPrice)}</strong>
          </div>
          <Button
            secondary
            onClick={() => go(host ? 27 : 12, { vehicle: vehicle.id })}
          >
            {host ? "차량 관리" : "차량 상세 보기"}
          </Button>
        </div>
      </div>
    </article>
  );
}
export function NeedLogin() {
  const { go } = useApp();
  return (
    <>
      <Intro
        title="로그인이 필요해요"
        description="내 예약과 정보를 안전하게 확인하세요."
      />
      <Button onClick={() => go(3)}>로그인하기</Button>
      <Button secondary onClick={() => go(1)}>
        차량 둘러보기
      </Button>
    </>
  );
}
