import "dotenv/config";
import { z } from "zod";
export const config = z
  .object({
    NODE_ENV: z
      .enum(["development", "test", "production"])
      .default("development"),
    HOST: z.string().default("127.0.0.1"),
    PORT: z.coerce.number().int().positive().default(3001),
    TRUST_PROXY_HOPS: z.coerce.number().int().min(0).max(10).default(0),
    SERVE_WEB: z.enum(["true", "false"]).default("false"),
    APP_ORIGIN: z.url().default("http://127.0.0.1:5173"),
    DB_HOST: z.string().default("127.0.0.1"),
    DB_PORT: z.coerce.number().default(3307),
    DB_NAME: z
      .string()
      .regex(/^[a-zA-Z0-9_]+$/)
      .default("geuncha"),
    DB_USER: z.string().default("geuncha"),
    DB_PASSWORD: z.string().min(1),
    PROVIDER_MODE: z
      .enum(["development", "unconfigured"])
      .default("unconfigured"),
    // 배포 환경에서도 외부 인증·결제 대신 모의 처리를 사용할 때만 켜.
    DEMO_MODE: z
      .enum(["true", "false"])
      .default("false")
      .transform((value) => value === "true"),
    DEMO_AUTH_ENABLED: z
      .enum(["true", "false"])
      .default("false")
      .transform((value) => value === "true"),
    AI_PROVIDER: z.enum(["bedrock", "unconfigured"]).default("bedrock"),
    AI_DEMO_MODE: z
      .enum(["true", "false"])
      .default("false")
      .transform((value) => value === "true"),
    AWS_REGION: z.string().default("ap-northeast-2"),
    BEDROCK_MODEL_ID: z.string().default("apac.amazon.nova-lite-v1:0"),
    SESSION_DAYS: z.coerce.number().min(1).max(30).default(7),
    UPLOAD_DIR: z.string().default(".runtime/uploads"),
  })
  .parse(process.env);
export const testModeEnabled =
  config.DEMO_MODE || config.PROVIDER_MODE === "development";
export const aiDemoEnabled = config.DEMO_MODE || config.AI_DEMO_MODE;
export const phoneDemoEnabled = testModeEnabled || config.DEMO_AUTH_ENABLED;
if (config.NODE_ENV === "production" && config.PROVIDER_MODE === "development")
  throw new Error(
    "운영 환경에서는 개발용 인증·결제 공급자를 사용할 수 없습니다.",
  );
if (config.NODE_ENV === "production" && config.DEMO_AUTH_ENABLED)
  console.warn(
    "DEMO_AUTH_ENABLED is on: phone verification codes are shown in the app; demonstration use only.",
  );
if (config.NODE_ENV === "production" && config.AI_DEMO_MODE)
  console.warn(
    "AI_DEMO_MODE is on: AI screens show labeled example results and do not call Amazon Bedrock.",
  );
