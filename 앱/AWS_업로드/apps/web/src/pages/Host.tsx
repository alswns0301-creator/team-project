import { CalendarInput } from "../CalendarInput";
import { useState } from "react";
import type { Vehicle } from "../../../../packages/contracts";
import { photoAngles } from "../../../../packages/contracts";
import { aiMinimumWait, api, money, time, stateLabels, withMinimumWait } from "../api";
import {
  Button,
  AIWaiting,
  Card,
  Form,
  Input,
  Intro,
  Load,
  Menu,
  NeedLogin,
  Notice,
  Row,
  Select,
  Textarea,
  VehicleCard,
  useApp,
  useData,
} from "../components";
import { PhotoGrid, angleLabels, type Photo } from "../PhotoGrid";
import { LocationPicker } from "../LocationPicker";
import { BookingDetail } from "./Guest";
export function HostPage({ screen }: { screen: number }) {
  const { user, go } = useApp();
  if (!user) return <NeedLogin />;
  if (!user.roles.includes("host"))
    return (
      <>
        <Intro
          title="내 차를 공유해 볼까요?"
          description="호스트 역할을 추가하면 차량을 등록할 수 있어요."
        />
        <Button onClick={() => go(2)}>호스트 시작하기</Button>
      </>
    );
  if (screen === 25) return <Dashboard />;
  if (screen === 26) return <VehicleList />;
  if (screen === 34) return <HostBookings />;
  if (screen === 35) return <BookingDetail host />;
  if (screen === 36) return <Earnings />;
  if (screen === 51) return <GuestProfile />;
  if (screen === 53) return <InspectionAIExample />;
  return <Registration screen={screen} />;
}
function Dashboard() {
  const { go } = useApp(),
    dashboard = useData<any>("/host/dashboard"),
    earnings = useData<any>("/host/earnings"),
    vehicles = useData<Vehicle[]>("/host/vehicles"),
    requests = useData<any[]>("/host/bookings?status=REQUESTED");
  return (
    <>
      <div className="eyebrow">호스트 모드</div>
      <Intro
        title="내 차가 만드는 새로운 일상"
        description="차량과 예약을 한눈에 관리해요."
      />
      <Load resource={earnings}>
        {(e) => (
          <div className="earnings-hero">
            <span>이번 달 예상 수익</span>
            <strong>{money(e.estimated)}</strong>
            <button onClick={() => go(36)}>수익 상세 보기</button>
          </div>
        )}
      </Load>
      <Load resource={dashboard}>
        {(d) => (
          <div className="columns">
            <Card>
              <Menu
                label="내 차량"
                detail={`${d.vehicleCount}대`}
                onClick={() => go(26)}
              />
            </Card>
            <Card>
              <Menu
                label="새 예약 요청"
                detail={`${d.pendingRequests}건`}
                onClick={() => go(34)}
              />
            </Card>
          </div>
        )}
      </Load>
      <Menu label="내 차량" onClick={() => go(26)} />
      <Load resource={vehicles}>
        {(list) =>
          list.length ? (
            list
              .slice(0, 2)
              .map((v: Vehicle) => <VehicleCard key={v.id} vehicle={v} host />)
          ) : (
            <Button secondary onClick={() => go(28, { vehicle: null })}>
              첫 차량 등록하기
            </Button>
          )
        }
      </Load>
      <Menu label="새 예약 요청" onClick={() => go(34)} />
      <Load resource={requests}>
        {(list) =>
          list.length ? (
            list.map((b: any) => (
              <Card key={b.id}>
                <Menu
                  label={`${b.guestNickname}님 · ${b.vehicleName}`}
                  detail={time(b.startsAt)}
                  onClick={() =>
                    go(35, { booking: b.id, vehicle: b.vehicleId })
                  }
                />
              </Card>
            ))
          ) : (
            <Notice>새 예약 요청이 없습니다.</Notice>
          )
        }
      </Load>
    </>
  );
}
function VehicleList() {
  const { go } = useApp(),
    [page, setPage] = useState(1),
    vehicles = useData<Vehicle[]>(`/host/vehicles?page=${page}`);
  return (
    <>
      <Intro
        title="차량 관리"
        description="정보·사진·요금·대여 상태를 관리해요."
      />
      <Load resource={vehicles}>
        {(list) => (
          <>
            {list.length ? (
              list.map((v: Vehicle) => (
                <Menu
                  key={v.id}
                  label={v.name}
                  detail={`${stateLabels[v.status] || "상태 확인 중"} · ${money(v.dailyPrice)} / 일`}
                  onClick={() => go(27, { vehicle: v.id })}
                />
              ))
            ) : (
              <Notice>등록 차량이 없습니다.</Notice>
            )}
            <div className="columns">
              <Button
                secondary
                disabled={page === 1}
                onClick={() => setPage((v) => v - 1)}
              >
                이전 20대
              </Button>
              <Button
                secondary
                disabled={list.length < 20}
                onClick={() => setPage((v) => v + 1)}
              >
                다음 20대
              </Button>
            </div>
          </>
        )}
      </Load>
      <Button onClick={() => go(28, { vehicle: null })}>＋ 차량 추가</Button>
    </>
  );
}
function Registration({ screen }: { screen: number }) {
  const { params, go } = useApp(),
    id = params.get("vehicle"),
    vehicle = useData<Vehicle & Record<string, any>>(
      id ? `/host/vehicles/${id}` : null,
    );
  if (screen === 28 && !id) return <BasicForm />;
  if (!id)
    return (
      <>
        <Notice>등록 또는 관리할 차량을 선택해 주세요.</Notice>
        <Button onClick={() => go(26)}>차량 관리</Button>
      </>
    );
  return (
    <Load resource={vehicle}>
      {(v) => {
        if (screen === 28) return <BasicForm vehicle={v} />;
        if (screen === 27) return <VehicleEdit vehicle={v} />;
        if (screen === 29) return <Specs vehicle={v} />;
        if (screen === 30) return <Details vehicle={v} />;
        if (screen === 31) return <Photos vehicle={v} />;
        if (screen === 32) return <Grade id={id} />;
        if (screen === 33) return <Availability vehicle={v} />;
        if (screen === 49) return <Saved id={id} />;
        if (screen === 50) return <PricingReason id={id} />;
        return null;
      }}
    </Load>
  );
}
function BasicForm({ vehicle }: { vehicle?: Vehicle & Record<string, any> }) {
  const { go } = useApp();
  return (
    <>
      <Intro
        title="내 차를 소개해 주세요"
        description="차량 기본 정보를 저장한 뒤 종류와 사양을 입력합니다."
      />
      <Form
        submit="차량 종류와 상세 정보"
        onSubmit={async (d) => {
          const body = { ...d, year: Number(d.year) };
          if (vehicle) {
            await api(`/host/vehicles/${vehicle.id}/basic`, "PATCH", {
              ...body,
              version: vehicle.version,
            });
            go(29);
          } else {
            const result = await api("/host/vehicles", "POST", body);
            go(29, { vehicle: result.id });
          }
        }}
      >
        <Input
          label="차량명"
          name="name"
          value={vehicle?.name}
          placeholder="예: 기아 EV6 롱레인지"
        />
        <Input
          label="연식"
          name="year"
          type="number"
          min={1980}
          max={new Date().getFullYear() + 1}
          value={vehicle?.year ?? new Date().getFullYear()}
        />
        <Input
          label="차량 번호"
          name="registrationPlate"
          value={vehicle?.registrationPlate}
          placeholder="12가 3456"
        />
        <Input
          label="등록 지역"
          name="area"
          value={vehicle?.area ?? "서울시 관악구"}
        />
      </Form>
    </>
  );
}
function VehicleEdit({
  vehicle: v,
}: {
  vehicle: Vehicle & Record<string, any>;
}) {
  const { go, refresh } = useApp(),
    [confirmDelete, setConfirmDelete] = useState(false);
  return (
    <>
      <Intro
        title={v.name}
        description={`현재 상태 · ${stateLabels[v.status] || "확인 중"}`}
      />
      <Card>
        {[
          [28, "기본 정보", `${v.year}년 · ${v.registrationPlate}`],
          [
            29,
            "차량 종류와 사양",
            `${v.bodyType} · ${v.fuel} · ${v.seats}인승`,
          ],
          [30, "세부사항과 인수 위치", v.pickupAddress],
          [31, "차량 사진", `${v.photos.length}/8장`],
          [32, "AI 외관 분석", v.grade ? `참고 등급 ${v.grade}` : "분석 전"],
          [33, "일정과 요금", `${money(v.dailyPrice)} / 일`],
        ].map(([screen, label, detail]) => (
          <Menu
            key={screen}
            label={String(label)}
            detail={String(detail ?? "")}
            onClick={() => go(Number(screen))}
          />
        ))}
      </Card>
      {v.status === "published" && (
        <Form
          submit="차량 비공개로 전환"
          onSubmit={async () => {
            await api(`/host/vehicles/${v.id}/hide`, "POST");
            refresh();
          }}
        />
      )}
      {v.status !== "published" && (
        <Form
          submit="공개 전환"
          onSubmit={async () => {
            await api(`/host/vehicles/${v.id}/publish`, "POST");
            refresh();
          }}
        />
      )}
      <Button secondary onClick={() => setConfirmDelete(!confirmDelete)}>
        차량 삭제
      </Button>
      {confirmDelete && (
        <Card>
          <Notice>
            차량은 목록에서 숨겨지고 기존 예약 이력은 보존됩니다. 진행 중인
            예약이 있으면 삭제할 수 없습니다.
          </Notice>
          <Form
            submit="차량 삭제 확인"
            onSubmit={async () => {
              await api(`/host/vehicles/${v.id}`, "DELETE");
              go(26, { vehicle: null });
            }}
          />
        </Card>
      )}
    </>
  );
}
function Specs({ vehicle: v }: { vehicle: Vehicle }) {
  const { go } = useApp(),
    [fuel, setFuel] = useState(v.fuel);
  return (
    <>
      <Intro title="차량 종류와 주요 사양" />
      <Form
        submit="추가 세부사항 입력"
        onSubmit={async (d) => {
          await api(`/host/vehicles/${v.id}/specs`, "PATCH", {
            ...d,
            fuel,
            seats: Number(d.seats),
            efficiency: Number(d.efficiency),
            efficiencyUnit: fuel === "전기차" ? "km/kWh" : "km/L",
            version: v.version,
          });
          go(30);
        }}
      >
        <fieldset>
          <legend>차량 크기</legend>
          <div className="chips">
            {["소형", "중형", "대형"].map((size) => (
              <label className="check" key={size}>
                <input
                  type="radio"
                  name="size"
                  value={size}
                  defaultChecked={v.size === size}
                  required
                />
                {size}
              </label>
            ))}
          </div>
        </fieldset>
        <Select
          name="bodyType"
          label="차체 형태"
          options={["세단", "SUV", "경차", "밴"]}
          value={v.bodyType}
        />
        <label className="field">
          <span>연료 종류</span>
          <select value={fuel} onChange={(e) => setFuel(e.target.value)}>
            {["가솔린", "경유", "하이브리드", "전기차"].map((f) => (
              <option key={f}>{f}</option>
            ))}
          </select>
        </label>
        <Select
          label="탑승 인원"
          name="seats"
          options={["2", "4", "5", "7", "9", "12"]}
          value={String(v.seats)}
        />
        <Select
          label="변속기"
          name="transmission"
          options={["자동", "수동"]}
          value={v.transmission}
        />
        <Input
          label={`복합 연비 (${fuel === "전기차" ? "km/kWh" : "km/L"})`}
          name="efficiency"
          type="number"
          min={0.1}
          max={100}
          value={v.efficiency}
        />
      </Form>
    </>
  );
}
function Details({ vehicle: v }: { vehicle: Vehicle & Record<string, any> }) {
  const { go } = useApp(),
    [options, setOptions] = useState<string[]>(
      v.options.filter((option) =>
        ["충전카드", "블루투스", "카시트", "내비게이션", "후방카메라"].includes(
          option,
        ),
      ),
    ),
    [coords, setCoords] = useState({
      latitude: v.latitude,
      longitude: v.longitude,
    }),
    [pickupAddress, setPickupAddress] = useState(v.pickupAddress ?? ""),
    [pinSelected, setPinSelected] = useState(false);
  return (
    <>
      <Intro
        title="차량 세부사항을 입력해요"
        description="예약 전에 게스트가 확인하는 정보입니다."
      />
      <Form
        submit="세부 정보 저장"
        onSubmit={async (d) => {
          await api(`/host/vehicles/${v.id}/details`, "PATCH", {
            ...d,
            ...coords,
            options: [
              ...new Set([
                ...options,
                ...d.customOptions
                  .split(",")
                  .map((x) => x.trim())
                  .filter(Boolean),
              ]),
            ],
            version: v.version,
          });
          go(v.status === "draft" ? 49 : 27);
        }}
      >
        <LocationPicker
          {...coords}
          onChange={(latitude, longitude) => {
            setCoords({ latitude, longitude });
            setPinSelected(true);
            setPickupAddress("지도에서 선택한 픽업 위치");
          }}
        />
        {pinSelected && (
          <Notice>
            지도에 찍은 위치를 저장할 수 있어. 장소 이름은 아래에서 바꿔도 돼.
          </Notice>
        )}
        <label className="field">
          <span>픽업 주소 또는 장소 이름</span>
          <input
            name="pickupAddress"
            required
            maxLength={300}
            value={pickupAddress}
            onChange={(event) => setPickupAddress(event.target.value)}
          />
        </label>
        <Textarea
          label="인수 안내"
          name="pickupInstructions"
          value={v.pickupInstructions}
        />
        <h2 className="section-title">포함된 편의 옵션</h2>
        <div className="chips">
          {["충전카드", "블루투스", "카시트", "내비게이션", "후방카메라"].map(
            (option) => (
              <label className="check" key={option}>
                <input
                  type="checkbox"
                  checked={options.includes(option)}
                  onChange={(e) =>
                    setOptions(
                      e.target.checked
                        ? [...options, option]
                        : options.filter((o) => o !== option),
                    )
                  }
                />
                {option}
              </label>
            ),
          )}
        </div>
        <Input
          label="추가 편의 옵션 (쉼표로 구분)"
          name="customOptions"
          required={false}
          value={v.options
            .filter(
              (option) =>
                ![
                  "충전카드",
                  "블루투스",
                  "카시트",
                  "내비게이션",
                  "후방카메라",
                ].includes(option),
            )
            .join(", ")}
        />
        <Textarea label="차량 소개" name="description" value={v.description} />
      </Form>
    </>
  );
}
function Photos({ vehicle: v }: { vehicle: Vehicle }) {
  const aiStatus = useData<{ aiDemoMode: boolean }>("/health"),
    aiDemoMode = aiStatus.data?.aiDemoMode === true;
  const [photos, setPhotos] = useState<Photo[]>(
      v.photos.map((p) => ({ angle: p.angle, uploadId: p.id, url: p.url })),
    ),
    [busy, setBusy] = useState(false),
    [analyzing, setAnalyzing] = useState(false),
    { go } = useApp();
  return (
    <>
      <Intro
        title="차량 외관 사진을 등록해요"
        description="밝은 곳에서 차량 전체가 보이게 촬영해 주세요."
      />
      <PhotoGrid
        angles={[...photoAngles]}
        purpose="vehicle-photo"
        photos={photos}
        onChange={setPhotos}
        onBusy={setBusy}
      />
      <p className="muted">{photos.length}/8장 등록</p>
      <Form
        submit="사진 저장하고 AI 분석"
        onSubmit={async () => {
          if (busy) throw new Error("사진 업로드를 기다려 주세요.");
          const complete = photoAngles.every((angle) =>
            photos.some((photo) => photo.angle === angle),
          );
          if (!complete && (!aiDemoMode || photos.length > 0))
            throw new Error("8방향 사진을 모두 올려 주세요.");
          setAnalyzing(true);
          try {
            const saveAndAnalyze = async () => {
              if (complete)
                await api(`/host/vehicles/${v.id}/photos`, "PUT", {
                  photos: photos.map(({ angle, uploadId }) => ({
                    angle,
                    uploadId,
                  })),
                  version: v.version,
                });
              await api(`/host/vehicles/${v.id}/analysis`, "POST");
            };
            await withMinimumWait(saveAndAnalyze(), aiMinimumWait);
            go(32);
          } finally {
            setAnalyzing(false);
          }
        }}
      />
      <Notice>
        {aiDemoMode
          ? "사진을 올리기 전에도 외관 분석 예시를 확인할 수 있어요."
          : "AI가 차량 사진 8장을 분석해 외관 참고 결과를 제공합니다. 차량 진위 확인이나 현장 점검을 대신하지 않습니다."}
      </Notice>
      {analyzing && <AIWaiting />}
    </>
  );
}
function Grade({ id }: { id: string }) {
  const { go, refresh } = useApp(),
    analysis = useData<any>(`/host/vehicles/${id}/analysis`),
    vehicle = useData<Vehicle>(`/host/vehicles/${id}`);
  const [analyzing, setAnalyzing] = useState(false);
  return (
    <>
      <Intro title="차량 외관 분석" />
      {analyzing ? (
        <AIWaiting />
      ) : (
        <Load resource={analysis}>
          {(a) => (
            <>
              <div className="grade-badge">{a.grade}</div>
              <Card>
                <h2>AI 외관 분석 참고 결과</h2>
                <p className="muted">{a.message}</p>
                {a.confidence && (
                  <p>
                    분석 신뢰도:{" "}
                    {(
                      { high: "높음", medium: "보통", low: "낮음" } as Record<
                        string,
                        string
                      >
                    )[a.confidence] ?? a.confidence}
                  </p>
                )}
              </Card>
              {a.findings?.length > 0 && (
                <Load resource={vehicle}>
                  {(v) => (
                    <div className="comparison-photos">
                      {a.findings.map((finding: any, index: number) => {
                        const photo = v.photos.find(
                          (item) =>
                            item.angle === (finding.angle ?? finding.area),
                        );
                        return (
                          <Card key={`${finding.area}-${index}`}>
                            {photo && (
                              <a
                                href={photo.url}
                                target="_blank"
                                rel="noreferrer"
                              >
                                <img
                                  src={photo.url}
                                  alt={
                                    angleLabels[photo.angle] ??
                                    "확인이 필요한 차량 사진"
                                  }
                                />
                              </a>
                            )}
                            <p className="comparison-issue">
                              {angleLabels[finding.area] ?? finding.area} ·{" "}
                              {finding.issue}
                            </p>
                          </Card>
                        );
                      })}
                    </div>
                  )}
                </Load>
              )}
              <Button onClick={() => go(33)}>등급 확인하고 일정 설정</Button>
              {a.mode === "demo" && (
                <Button secondary onClick={() => go(53)}>
                  인수·반납 사진 비교 예시 보기
                </Button>
              )}
            </>
          )}
        </Load>
      )}
      {!analysis.loading && !analysis.data && (
        <Notice>저장된 분석 결과가 없습니다. 사진을 먼저 등록해 주세요.</Notice>
      )}
      <Form
        submit="AI 분석 다시 요청"
        onSubmit={async () => {
          setAnalyzing(true);
          try {
            await withMinimumWait(
              api(`/host/vehicles/${id}/analysis`, "POST"),
              aiMinimumWait,
            );
            refresh();
          } finally {
            setAnalyzing(false);
          }
        }}
      />
      <Button secondary onClick={() => go(31)}>
        사진 관리
      </Button>
    </>
  );
}
function InspectionAIExample() {
  const { go } = useApp(),
    example = useData<any>("/host/ai-demo/inspection-comparison");
  return (
    <>
      <Intro
        title="인수·반납 사진 비교 AI 예시"
        description="비교 화면에 어떤 결과가 표시되는지 보여 주는 예시예요."
      />
      <Load resource={example}>
        {(data) => (
          <>
            <Notice>{data.summary}</Notice>
            {data.candidates.map((candidate: any) => (
              <Card key={candidate.angle}>
                <strong>
                  {angleLabels[candidate.angle] ?? candidate.angle}
                </strong>
                <p>{candidate.detail}</p>
                <small>
                  {candidate.result === "possible_new_damage"
                    ? "새 손상 후보"
                    : candidate.result === "no_clear_change"
                      ? "뚜렷한 변화 없음"
                      : "판단 어려움"}
                  {" · 분석 신뢰도: "}
                  {candidate.confidence === "high"
                    ? "높음"
                    : candidate.confidence === "medium"
                      ? "보통"
                      : "낮음"}
                </small>
              </Card>
            ))}
          </>
        )}
      </Load>
      <Button onClick={() => go(32)}>외관 분석 결과로 돌아가기</Button>
    </>
  );
}
function Availability({ vehicle: v }: { vehicle: Vehicle }) {
  const { go, notify } = useApp(),
    [dailyPrice, setDailyPrice] = useState(v.dailyPrice),
    recommendation = useData<any>(
      `/host/vehicles/${v.id}/pricing-recommendation`,
    ),
    periods = useData<any[]>(`/host/vehicles/${v.id}/availability`),
    [ranges, setRanges] = useState<
      { startsAt: string; endsAt: string }[] | null
    >(null);
  const local = (value: string) =>
    new Date(
      Date.parse(value.includes("T") ? value : value.replace(" ", "T") + "Z") +
        9 * 3600000,
    )
      .toISOString()
      .slice(0, 16);
  return (
    <>
      <Intro title="일정과 요금을 설정해요" />
      <label className="field">
        <span>1일 대여료 (원)</span>
        <input
          type="number"
          min={1}
          max={1000000}
          value={dailyPrice}
          onChange={(e) => setDailyPrice(Number(e.target.value))}
        />
      </label>
      <Load resource={recommendation}>
        {(r) => <Notice>추천 일일 요금 {money(r.amount)}</Notice>}
      </Load>
      <Menu
        label="AI 요금 추천"
        detail="등록된 차량 정보를 참고한 추천 요금"
        onClick={() => go(50)}
      />
      <Load resource={periods}>
        {(saved) => {
          const values =
            ranges ??
            (saved.length
              ? saved.map((p: any) => ({
                  startsAt: local(p.startsAt),
                  endsAt: local(p.endsAt),
                }))
              : [
                  {
                    startsAt: new Date(Date.now() + 9 * 3600000)
                      .toISOString()
                      .slice(0, 16),
                    endsAt: new Date(Date.now() + 30 * 86400000 + 9 * 3600000)
                      .toISOString()
                      .slice(0, 16),
                  },
                ]);
          return (
            <div>
              {values.map((p, index) => (
                <Card key={index}>
                  <div className="field">
                    <span>가능 시작 · 한국 시각</span>
                    <CalendarInput
                      value={p.startsAt}
                      onChange={(e) =>
                        setRanges(
                          values.map((item, i) =>
                            i === index
                              ? { ...item, startsAt: e.target.value }
                              : item,
                          ),
                        )
                      }
                    />
                  </div>
                  <div className="field">
                    <span>가능 종료 · 한국 시각</span>
                    <CalendarInput
                      value={p.endsAt}
                      onChange={(e) =>
                        setRanges(
                          values.map((item, i) =>
                            i === index
                              ? { ...item, endsAt: e.target.value }
                              : item,
                          ),
                        )
                      }
                    />
                  </div>
                  {values.length > 1 && (
                    <Button
                      secondary
                      onClick={() =>
                        setRanges(values.filter((_, i) => i !== index))
                      }
                    >
                      이 기간 삭제
                    </Button>
                  )}
                </Card>
              ))}
              <Button
                secondary
                disabled={values.length >= 24}
                onClick={() =>
                  setRanges([
                    ...values,
                    { startsAt: values.at(-1)!.endsAt, endsAt: "" },
                  ])
                }
              >
                ＋ 가능 기간 추가
              </Button>
            </div>
          );
        }}
      </Load>
      <Form
        submit={
          v.status === "published"
            ? "변경 사항 적용"
            : "차량 공개하고 예약 받기"
        }
        onSubmit={async () => {
          if (!periods.data)
            throw new Error("일정을 불러온 뒤 다시 시도해 주세요.");
          if (
            !Number.isInteger(dailyPrice) ||
            dailyPrice < 1 ||
            dailyPrice > 1000000
          )
            throw new Error("일일 요금은 1원부터 100만 원까지 입력해 주세요.");
          const values =
            ranges ??
            (periods.data.length
              ? periods.data.map((p: any) => ({
                  startsAt: local(p.startsAt),
                  endsAt: local(p.endsAt),
                }))
              : [
                  {
                    startsAt: local(new Date().toISOString()),
                    endsAt: local(
                      new Date(Date.now() + 30 * 86400000).toISOString(),
                    ),
                  },
                ]);
          if (
            values.some(
              (p) => !p.startsAt || !p.endsAt || p.endsAt <= p.startsAt,
            )
          )
            throw new Error("대여 가능 시작과 종료 시간을 확인해 주세요.");
          await api(`/host/vehicles/${v.id}/availability`, "PUT", {
            periods: values.map((p) => ({
              startsAt: new Date(p.startsAt + ":00+09:00").toISOString(),
              endsAt: new Date(p.endsAt + ":00+09:00").toISOString(),
            })),
          });
          await api(`/host/vehicles/${v.id}/pricing`, "PATCH", {
            dailyPrice,
            version: v.version,
          });
          if (v.status !== "published")
            await api(`/host/vehicles/${v.id}/publish`, "POST");
          notify("일정과 요금을 반영했습니다.");
          go(26);
        }}
      />
      <Notice>
        공개 조건: 기본·세부 정보, 8방향 사진, 개발 차량 인증·분석, 가용 기간이
        필요합니다.
      </Notice>
    </>
  );
}
function Saved({ id }: { id: string }) {
  const { go } = useApp(),
    progress = useData<any>(`/host/vehicles/${id}/registration-progress`);
  return (
    <Load resource={progress}>
      {(p) => (
        <>
          <div className="success-mark">✓</div>
          <Intro
            title={
              p.detailsSavedAt
                ? "세부 정보가 저장됐어요"
                : "세부 정보 저장을 완료해 주세요"
            }
            description="실제 저장 결과를 확인했습니다."
          />
          <Card>
            <h2>{p.name}</h2>
            <p className="muted">
              {p.year}년식 · {p.fuel} · {p.seats}인승
            </p>
          </Card>
          <Button onClick={() => go(p.nextStep)}>
            {p.detailsSavedAt ? "사진 등록 계속하기" : "세부 정보 입력"}
          </Button>
        </>
      )}
    </Load>
  );
}
function PricingReason({ id }: { id: string }) {
  const { go } = useApp(),
    recommendation = useData<any>(
      `/host/vehicles/${id}/pricing-recommendation`,
    );
  return (
    <>
      <Intro title="이 요금을 추천한 이유" />
      <Load resource={recommendation}>
        {(r) => (
          <>
            <div className="earnings-hero">
              <span>AI 추천 하루 요금</span>
              <strong>{money(r.amount)}</strong>
              <small>현재 설정 {money(r.currentPrice)}</small>
            </div>
            <Card>
              <Row label="비교 차량 수" value={`${r.samples}대`} />
              <Row
                label="같은 차체 평균"
                value={
                  r.average ? money(r.average) : "비교 표본 없음 · 현재가 기준"
                }
              />
              <Row label="외관 참고 등급" value={r.grade || "분석 전"} />
            </Card>
            <Notice>
              {r.message} 실제 수요·예약률 상승을 보장하지 않습니다.
            </Notice>
            <Form
              submit={`${money(r.amount)} 적용하기`}
              onSubmit={async () => {
                await api(
                  `/host/vehicles/${id}/pricing-recommendation/apply`,
                  "POST",
                  { recommendationId: r.id },
                );
                go(33);
              }}
            />
          </>
        )}
      </Load>
    </>
  );
}
function HostBookings() {
  const { go } = useApp(),
    [status, setStatus] = useState(""),
    [page, setPage] = useState(1),
    bookings = useData<any[]>(
      `/host/bookings?page=${page}${status ? "&status=" + status : ""}`,
    );
  return (
    <>
      <Intro title="예약 일정을 관리해요" />
      <div className="chips">
        {[
          ["", "전체"],
          ["REQUESTED", "확인 필요"],
          ["APPROVED", "결제 대기"],
          ["CONFIRMED", "확정"],
          ["IN_USE", "이용 중"],
          ["COMPLETED", "완료"],
        ].map(([key, label]) => (
          <button
            className={status === key ? "selected" : ""}
            key={key}
            onClick={() => {
              setStatus(key);
              setPage(1);
            }}
          >
            {label}
          </button>
        ))}
      </div>
      <Load resource={bookings}>
        {(list) => (
          <>
            {list.length ? (
              list.map((b: any) => (
                <Card key={b.id}>
                  <span className="pill">{stateLabels[b.status]}</span>
                  <Menu
                    label={`${b.guestNickname}님 · ${b.vehicleName}`}
                    detail={`${time(b.startsAt)} ~ ${time(b.endsAt)}`}
                    onClick={() =>
                      go(35, { booking: b.id, vehicle: b.vehicleId })
                    }
                  />
                  <Row label="예상 정산" value={money(b.hostNet)} />
                </Card>
              ))
            ) : (
              <Notice>해당하는 예약이 없습니다.</Notice>
            )}
            <div className="columns">
              <Button
                secondary
                disabled={page === 1}
                onClick={() => setPage((p) => p - 1)}
              >
                이전
              </Button>
              <Button
                secondary
                disabled={list.length < 20}
                onClick={() => setPage((p) => p + 1)}
              >
                다음
              </Button>
            </div>
          </>
        )}
      </Load>
    </>
  );
}
function Earnings() {
  const { go } = useApp(),
    [month, setMonth] = useState(
      new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 7),
    ),
    resource = useData<any>(`/host/earnings?month=${month}`);
  return (
    <>
      <Intro
        title="수익 대시보드"
        description="한국 시각의 대여 시작일을 기준으로 집계합니다."
      />
      <label className="field">
        <span>조회 월</span>
        <select value={month} onChange={(e) => setMonth(e.target.value)}>
          {Array.from({ length: 60 }, (_, i) => {
            const date = new Date();
            date.setDate(1);
            date.setMonth(date.getMonth() - i);
            const value =
              date.getFullYear() +
              "-" +
              String(date.getMonth() + 1).padStart(2, "0");
            return (
              <option key={value} value={value}>
                {value.replace("-", "년 ")}월
              </option>
            );
          })}
        </select>
      </label>
      <Load resource={resource}>
        {(e) => (
          <>
            <div className="earnings-hero">
              <span>선택한 달 예상 수익</span>
              <strong>{money(e.estimated)}</strong>
            </div>
            <Card>
              <Row label="완료한 대여의 확정 순수익" value={money(e.earned)} />
              <Row label="호스트 수수료 합계" value={money(e.commission)} />
              <Row label="지급 대기" value={money(e.pendingPayout)} />
              <Row label="실제 지급 완료" value={money(e.paidOut)} />
            </Card>
            <Notice>
              호스트 실제 계좌 지급 공급자는 미연동입니다. 수익 집계가 실제
              입금을 의미하지 않습니다.
            </Notice>
            <h2 className="section-title">예약별 정산 내역</h2>
            {e.records.map((b: any) => (
              <Card key={b.id}>
                <Menu
                  label={b.vehicleName}
                  detail={`${time(b.startsAt.replace(" ", "T") + "Z")} · ${stateLabels[b.status]}`}
                  onClick={() => go(35, { booking: b.id })}
                />
                <Row label="호스트 순수익" value={money(b.hostNet)} />
              </Card>
            ))}
          </>
        )}
      </Load>
    </>
  );
}
function GuestProfile() {
  const { params, go } = useApp(),
    [page, setPage] = useState(1),
    id = params.get("booking"),
    resource = useData<any>(
      id ? `/host/bookings/${id}/guest-profile?page=${page}` : null,
    );
  if (!id) return <Notice>예약 요청에서 게스트 평가를 선택해 주세요.</Notice>;
  return (
    <>
      <Intro title="게스트 매너와 평가" />
      <Load resource={resource}>
        {(p) => (
          <>
            <div className="profile-head">
              <span className="avatar">{p.nickname[0]}</span>
              <h1>{p.nickname}</h1>
              <p>
                이 예약의 게스트 · 인증 요약{" "}
                {
                  p.verifications.filter((v: any) => v.status === "success")
                    .length
                }
                건
              </p>
            </div>
            <Card>
              <Row label="매너온도" value={`${p.mannerTemperature}°`} />
              <Row label="완료 이용" value={`${p.totalTrips}회`} />
              <Row
                label="이전 평가"
                value={
                  p.count
                    ? `${Number(p.average).toFixed(1)} / 5 · ${p.count}건`
                    : "첫 평가를 기다리고 있어요"
                }
              />
            </Card>
            {p.reviews.map((r: any, i: number) => (
              <Card key={i}>
                <strong>
                  {r.author} · {"★".repeat(r.rating)}
                </strong>
                <p className="muted spaced">{r.content}</p>
              </Card>
            ))}
            <div className="columns">
              <Button
                secondary
                disabled={page === 1}
                onClick={() => setPage((p) => p - 1)}
              >
                이전
              </Button>
              <Button
                secondary
                disabled={p.reviews.length < 10}
                onClick={() => setPage((p) => p + 1)}
              >
                다음
              </Button>
            </div>
          </>
        )}
      </Load>
      <Button onClick={() => go(35)}>예약 요청 상세로 돌아가기</Button>
    </>
  );
}
