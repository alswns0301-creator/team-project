import { readFile } from "node:fs/promises";
import { createHash, randomInt } from "node:crypto";
import path from "node:path";
import {
  BedrockRuntimeClient,
  ConverseCommand,
  type ContentBlock,
} from "@aws-sdk/client-bedrock-runtime";
import sharp from "sharp";
import { z } from "zod";
import { photoAngles } from "../../../../packages/contracts/index.js";
import { config, aiDemoEnabled } from "../config.js";
import { json, one, pool, rows } from "../database/db.js";
import { AppError, ensure } from "../lib/errors.js";

const client = new BedrockRuntimeClient({
  region: config.AWS_REGION,
  maxAttempts: 2,
});

const gradeSchema = z.object({
  confidence: z.enum(["high", "medium", "low"]),
  summary: z.string().min(1).max(500),
  findings: z
    .array(
      z.object({
        angle: z.enum(photoAngles),
        area: z.string().min(1).max(40),
        issue: z.string().min(1).max(120),
        severity: z.enum(["minor", "moderate", "major"]),
      }),
    )
    .max(12),
});
const exteriorGrades = ["A", "B", "C", "D"] as const;
type ExteriorGrade = (typeof exteriorGrades)[number];

const pricingSchema = z.object({
  adjustmentPercent: z.number().finite(),
  reason: z.string().min(1).max(500),
});

const comparisonSchema = z.object({
  summary: z.string().min(1).max(500),
  candidates: z
    .array(
      z.object({
        angle: z.string().min(1).max(40),
        result: z.enum(["possible_new_damage", "no_clear_change", "uncertain"]),
        detail: z.string().min(1).max(240),
        confidence: z.enum(["high", "medium", "low"]),
      }),
    )
    .max(8),
});

function requireBedrock() {
  ensure(
    config.AI_PROVIDER === "bedrock",
    503,
    "AI_UNCONFIGURED",
    "AI 분석 공급자가 설정되지 않았습니다. 서버의 AI_PROVIDER 설정을 확인해 주세요.",
  );
}

async function askModel(
  prompt: string,
  images: { bytes: Uint8Array; format: "jpeg" }[] = [],
  maxTokens = 900,
) {
  requireBedrock();
  const content: ContentBlock[] = [{ text: prompt }];
  for (const image of images)
    content.push({
      image: { format: image.format, source: { bytes: image.bytes } },
    });
  try {
    const response = await client.send(
      new ConverseCommand({
        modelId: config.BEDROCK_MODEL_ID,
        system: [
          {
            text: "You are a cautious vehicle inspection assistant. Never claim certainty beyond the supplied evidence. Return only valid JSON matching the user's requested fields. Write Korean user-facing text.",
          },
        ],
        messages: [{ role: "user", content }],
        inferenceConfig: { maxTokens, temperature: 0.1 },
      }),
    );
    const text = response.output?.message?.content
      ?.flatMap((block) => ("text" in block && block.text ? [block.text] : []))
      .join("\n");
    if (!text) throw new Error("Empty model response");
    const json = text.match(/\{[\s\S]*\}/)?.[0];
    if (!json) throw new Error("Model did not return JSON");
    return JSON.parse(json) as unknown;
  } catch (error) {
    console.error("Bedrock inference failed", {
      name: error instanceof Error ? error.name : "UnknownError",
    });
    throw new AppError(
      502,
      "AI_REQUEST_FAILED",
      "AI 분석 요청을 처리하지 못했습니다. AWS Bedrock 권한·모델 설정을 확인한 뒤 다시 시도해 주세요.",
    );
  }
}

async function loadVehicleImages(vehicleId: string, ownerId: string) {
  const uploads = await rows(
    pool,
    "SELECT p.angle,u.id,u.storage_key,u.mime FROM vehicle_photos p JOIN uploads u ON u.id=p.upload_id WHERE p.vehicle_id=? AND u.owner_id=? ORDER BY p.sort_order",
    [vehicleId, ownerId],
  );
  ensure(
    uploads.length === 8,
    400,
    "PHOTOS_REQUIRED",
    "차량 외관 AI 분석에는 차량 소유자가 등록한 8장 사진이 필요합니다.",
  );
  const root = path.resolve(config.UPLOAD_DIR);
  return Promise.all(
    uploads.map(async (upload) => {
      ensure(
        ["image/jpeg", "image/png", "image/webp"].includes(upload.mime),
        400,
        "INVALID_IMAGE",
        "지원하지 않는 차량 사진 형식입니다.",
      );
      const filename = path.resolve(root, upload.storageKey);
      ensure(
        filename.startsWith(root + path.sep),
        400,
        "INVALID_IMAGE",
        "차량 사진 경로가 올바르지 않습니다.",
      );
      return { angle: upload.angle as string, image: await loadImage(filename) };
    }),
  );
}

async function loadImage(filename: string) {
  const source = await readFile(filename);
  const bytes = await sharp(source)
    .rotate()
    .resize({
      width: 1568,
      height: 1568,
      fit: "inside",
      withoutEnlargement: true,
    })
    .jpeg({ quality: 78, mozjpeg: true })
    .toBuffer();
  return { bytes: new Uint8Array(bytes), format: "jpeg" as const };
}

const gradeExamples: Record<
  ExteriorGrade,
  { summary: string; findings: z.infer<typeof gradeSchema>["findings"] }
> = {
  A: {
    summary: "뚜렷한 외관 손상이 없는 차량 예시야.",
    findings: [],
  },
  B: {
    summary: "우측 앞문에 경미한 사용 흔적이 있는 차량 예시야.",
    findings: [
      {
        angle: "right",
        area: "우측 앞문",
        issue: "작은 표면 흠집",
        severity: "minor",
      },
    ],
  },
  C: {
    summary: "뒷범퍼에 눈에 띄는 손상이 있는 차량 예시야.",
    findings: [
      {
        angle: "rear",
        area: "뒷범퍼",
        issue: "눈에 띄는 긁힘",
        severity: "moderate",
      },
    ],
  },
  D: {
    summary: "여러 부위에 심한 외관 손상이 있는 차량 예시야.",
    findings: [
      { angle: "front", area: "앞범퍼", issue: "범퍼 균열", severity: "major" },
      {
        angle: "rear-left",
        area: "좌측 뒷문",
        issue: "넓은 찌그러짐",
        severity: "major",
      },
    ],
  },
};

export function exteriorGrade(
  findings: z.infer<typeof gradeSchema>["findings"],
): ExteriorGrade {
  const majorAreas = new Set(
    findings
      .filter(({ severity }) => severity === "major")
      .map(({ area }) => area.trim()),
  );
  if (majorAreas.size > 1) return "D";
  if (
    majorAreas.size ||
    findings.some(({ severity }) => severity === "moderate")
  )
    return "C";
  return findings.length ? "B" : "A";
}

export async function analyzeVehicle(
  vehicleId: string,
  ownerId: string,
  previousGrade?: string,
) {
  if (aiDemoEnabled) {
    const choices = exteriorGrades.filter((grade) => grade !== previousGrade);
    const grade = choices[randomInt(choices.length)];
    const example = gradeExamples[grade];
    return {
      ...example,
      grade,
      mode: "demo",
      modelVersion: "demonstration-example",
      message: example.summary,
    };
  }
  const photos = await loadVehicleImages(vehicleId, ownerId);
  const raw = await askModel(
    [
      "차량 외관 사진 8장을 분석해 주세요. 사진에서 보이는 외관 상태만 평가하고 기계 상태, 사고 이력, 차량 진위는 추정하지 마세요.",
      "손상 정도는 minor=작은 표면 사용 흔적, moderate=눈에 띄는 긁힘·마모·움푹 패임, major=깨짐·큰 변형 같은 심한 손상으로 분류하세요.",
      "다른 각도에서 같은 부위의 손상이 보이면 한 번만 기록하세요. 뚜렷한 손상이 없으면 findings를 빈 배열로 반환하세요. 흐림이나 가림이 심하면 confidence를 low로 표시하세요.",
      `첨부 사진 순서: ${photos.map(({ angle }) => angle).join(", ")}. 각 발견의 angle에는 해당 부위를 가장 잘 보여 주는 첨부 사진의 방향을 적으세요.`,
      'JSON 형식: {"confidence":"high|medium|low","summary":"등급을 쓰지 않은 한국어 요약","findings":[{"angle":"첨부 사진 방향","area":"부위","issue":"사진에서 보이는 내용","severity":"minor|moderate|major"}]}. findings는 최대 12개입니다.',
    ].join("\n"),
    photos.map(({ image }) => image),
    1000,
  );
  const result = gradeSchema.safeParse(raw);
  ensure(
    result.success,
    502,
    "AI_INVALID_RESPONSE",
    "AI가 예상한 분석 결과를 반환하지 않았습니다. 다시 시도해 주세요.",
  );
  ensure(
    result.data.confidence !== "low" || result.data.findings.length > 0,
    422,
    "AI_PHOTOS_UNCLEAR",
    "사진이 흐리거나 어두워 외관 상태를 평가하기 어려워. 밝은 곳에서 사진을 다시 찍어 올려 줘.",
  );
  return {
    ...result.data,
    grade: exteriorGrade(result.data.findings),
    mode: "bedrock",
    modelVersion: config.BEDROCK_MODEL_ID,
    message: `${result.data.summary} (AI 참고 결과이며 실제 차량 검수나 진위 확인을 대신하지 않습니다.)`,
  };
}

export async function recommendPrice(input: {
  name: string;
  year: number;
  fuel: string;
  bodyType: string;
  seats: number;
  area: string;
  dailyPrice: number;
  grade: string | null;
  averagePrice: number | null;
  samples: number;
}) {
  if (aiDemoEnabled)
    return {
      adjustmentPercent: input.samples >= 3 ? 5 : 0,
      reason:
        input.samples >= 3
          ? "비교 차량 표본과 외관 참고 등급을 반영한 요금 추천 예시입니다."
          : "비교 표본이 적어 현재 요금을 유지하는 요금 추천 예시입니다.",
      mode: "demo",
      modelVersion: "demonstration-example",
    };
  const raw = await askModel(
    [
      "중고 차량 공유 서비스의 1일 대여료 조언자입니다. 아래 JSON 차량 정보와 실제 비교 표본만 사용해 현재 요금 대비 조정률과 한국어 근거를 제안하세요.",
      "비교 표본이 3개 미만이면 시장 평균이 충분하지 않다고 명시하고, 가격 조정은 0%에 가깝게 제안하세요. 입력에 없는 수요·예약률·지역 시세를 꾸며내지 마세요.",
      "등급은 AI 외관 참고 등급이므로 작은 요소로만 반영하세요. 조정률은 -20에서 20 사이 숫자입니다.",
      'JSON 형식: {"adjustmentPercent":숫자,"reason":"한국어 1~3문장"}.',
      JSON.stringify(input),
    ].join("\n"),
    [],
    300,
  );
  const parsed = pricingSchema.safeParse(raw);
  ensure(
    parsed.success,
    502,
    "AI_INVALID_RESPONSE",
    "AI가 예상한 가격 추천 결과를 반환하지 않았습니다. 다시 시도해 주세요.",
  );
  return {
    ...parsed.data,
    mode: "bedrock",
    modelVersion: config.BEDROCK_MODEL_ID,
  };
}

export function inspectionComparisonExample() {
  return {
    summary:
      "비교 결과 예시: 반납 사진의 우측 앞문에 새 흠집이 의심돼요. 차량 상태는 양쪽에서 원본 사진을 확인해 주세요.",
    candidates: [
      {
        angle: "front",
        result: "no_clear_change",
        detail: "뚜렷한 변화가 보이지 않는 예시",
        confidence: "medium",
      },
      {
        angle: "front-left",
        result: "no_clear_change",
        detail: "뚜렷한 변화가 보이지 않는 예시",
        confidence: "medium",
      },
      {
        angle: "left",
        result: "no_clear_change",
        detail: "뚜렷한 변화가 보이지 않는 예시",
        confidence: "low",
      },
      {
        angle: "rear-left",
        result: "uncertain",
        detail: "조명 차이로 판단하기 어려운 예시",
        confidence: "low",
      },
      {
        angle: "rear",
        result: "no_clear_change",
        detail: "뚜렷한 변화가 보이지 않는 예시",
        confidence: "medium",
      },
      {
        angle: "rear-right",
        result: "no_clear_change",
        detail: "뚜렷한 변화가 보이지 않는 예시",
        confidence: "medium",
      },
      {
        angle: "right",
        result: "possible_new_damage",
        detail: "우측 앞문 경미한 흠집 후보 예시",
        confidence: "medium",
      },
      {
        angle: "front-right",
        result: "no_clear_change",
        detail: "뚜렷한 변화가 보이지 않는 예시",
        confidence: "low",
      },
    ],
    mode: "demo",
    modelVersion: "demonstration-example",
    analysisStatus: "demo_example",
    createdAt: new Date().toISOString(),
  };
}

export async function compareInspectionDamage(bookingId: string) {
  if (aiDemoEnabled) {
    const example = inspectionComparisonExample();
    const offset = createHash("sha256").update(bookingId).digest()[0] % photoAngles.length;
    return {
      ...example,
      candidates: example.candidates.map((candidate, index) => ({
        ...candidate,
        angle: photoAngles[(index + offset) % photoAngles.length],
        detail: candidate.result === "possible_new_damage"
          ? "반납 사진에서 표면 흠집이 의심되는 예시"
          : candidate.detail,
      })),
    };
  }
  const photos = await rows(
    pool,
    "SELECT i.phase,i.status,p.angle,u.storage_key,u.mime FROM inspections i JOIN inspection_photos p ON p.inspection_id=i.id JOIN uploads u ON u.id=p.upload_id WHERE i.booking_id=? AND i.status='submitted' AND i.phase IN ('pickup','return') ORDER BY p.angle,FIELD(i.phase,'pickup','return')",
    [bookingId],
  );
  const byAngle = new Map<string, Record<string, (typeof photos)[number]>>();
  for (const photo of photos) {
    if (!photoAngles.some((angle) => angle === photo.angle)) continue;
    const pair = byAngle.get(photo.angle) ?? {};
    pair[photo.phase] = photo;
    byAngle.set(photo.angle, pair);
  }
  const pairs = [...byAngle.entries()].filter(
    ([, pair]) => pair.pickup && pair.return,
  );
  ensure(
    pairs.length === 8,
    409,
    "INSPECTIONS_INCOMPLETE",
    "인수와 반납 때 양쪽 모두 제출된 8방향 사진이 필요합니다.",
  );
  const root = path.resolve(config.UPLOAD_DIR);
  const ordered = pairs.flatMap(([angle, pair]) => [
    { angle, phase: "pickup", photo: pair.pickup! },
    { angle, phase: "return", photo: pair.return! },
  ]);
  const images = await Promise.all(
    ordered.map(async ({ photo }) => {
      ensure(
        ["image/jpeg", "image/png", "image/webp"].includes(photo.mime),
        400,
        "INVALID_IMAGE",
        "지원하지 않는 차량 사진 형식입니다.",
      );
      const filename = path.resolve(root, photo.storageKey);
      ensure(
        filename.startsWith(root + path.sep),
        400,
        "INVALID_IMAGE",
        "차량 사진 경로가 올바르지 않습니다.",
      );
      return loadImage(filename);
    }),
  );
  const sequence = ordered
    .map(({ angle, phase }, index) => `${index + 1}=${phase}:${angle}`)
    .join(", ");
  const raw = await askModel(
    [
      "예약 차량의 인수 사진과 반납 사진을 같은 방향끼리 비교해 새로 생겼을 가능성이 있는 외관 손상 후보를 찾으세요.",
      "각 사진은 아래 순서로 전달됩니다. 어두움, 각도 차이, 가림, 먼지로 확신할 수 없으면 uncertain으로 분류하세요. 사진만으로 발생 시점, 책임, 수리비를 확정하지 마세요.",
      `Image sequence: ${sequence}`,
      'JSON 형식: {"summary":"한국어 요약","candidates":[{"angle":"방향","result":"possible_new_damage|no_clear_change|uncertain","detail":"비교 근거","confidence":"high|medium|low"}]}. 각 방향마다 한 항목씩 총 8개를 반환하세요.',
    ].join("\n"),
    images,
    1200,
  );
  const parsed = comparisonSchema.safeParse(raw);
  ensure(
    parsed.success && parsed.data.candidates.length === 8,
    502,
    "AI_INVALID_RESPONSE",
    "AI가 예상한 사진 비교 결과를 반환하지 않았습니다. 다시 시도해 주세요.",
  );
  const result = {
    ...parsed.data,
    mode: "bedrock",
    modelVersion: config.BEDROCK_MODEL_ID,
    analysisStatus: "ai_candidates_require_human_review",
    createdAt: new Date().toISOString(),
  };
  await pool.query(
    "INSERT INTO ai_inspection_comparisons(booking_id,result_json) VALUES (?,?) ON DUPLICATE KEY UPDATE result_json=VALUES(result_json),created_at=UTC_TIMESTAMP(3)",
    [bookingId, JSON.stringify(result)],
  );
  return result;
}

export async function cachedInspectionComparison(bookingId: string) {
  const record = await one(
    pool,
    "SELECT result_json FROM ai_inspection_comparisons WHERE booking_id=?",
    [bookingId],
  );
  if (!record) return null;
  try {
    return json<Record<string, unknown> | null>(record.resultJson, null);
  } catch {
    return null;
  }
}
