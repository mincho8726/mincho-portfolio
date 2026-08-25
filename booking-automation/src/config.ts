import "dotenv/config";
import { z } from "zod";

const workDaysSchema = z
  .string()
  .default("1,2,3,4,5")
  .transform((value) =>
    value
      .split(",")
      .map((part) => Number.parseInt(part.trim(), 10))
      .filter((day) => Number.isInteger(day) && day >= 0 && day <= 6)
  );

const timeSchema = z.string().regex(/^([01]\d|2[0-3]):([0-5]\d)$/, "HH:mm形式で指定してください");

const envSchema = z.object({
  PORT: z.coerce.number().int().positive().default(8080),
  WEBHOOK_SHARED_SECRET: z.string().min(1, "WEBHOOK_SHARED_SECRETを設定してください"),
  TIMEZONE: z.string().default("Asia/Tokyo"),
  BASE_OFFICE_ADDRESS: z.string().min(1, "BASE_OFFICE_ADDRESSを設定してください"),
  GOOGLE_MAPS_API_KEY: z.string().min(1, "GOOGLE_MAPS_API_KEYを設定してください"),
  TRAVEL_MODE: z.enum(["driving", "transit", "walking", "bicycling"]).default("driving"),
  TRAVEL_BUFFER_MINUTES: z.coerce.number().int().min(0).default(10),
  GOOGLE_SERVICE_ACCOUNT_KEY_PATH: z.string().optional(),
  GOOGLE_SERVICE_ACCOUNT_KEY_JSON: z.string().optional(),
  GOOGLE_CALENDAR_ID: z.string().min(1, "GOOGLE_CALENDAR_IDを設定してください"),
  WORK_START: timeSchema.default("09:00"),
  WORK_END: timeSchema.default("18:00"),
  WORK_DAYS: workDaysSchema,
  SLOT_DURATION_MINUTES: z.coerce.number().int().positive().default(60),
  ALTERNATIVE_SEARCH_DAYS: z.coerce.number().int().positive().default(7),
  MAX_ALTERNATIVES: z.coerce.number().int().positive().default(3),
});

export type WorkingHoursConfig = {
  start: string;
  end: string;
  days: number[];
};

export type AppConfig = {
  port: number;
  webhookSharedSecret: string;
  timezone: string;
  baseOfficeAddress: string;
  googleMapsApiKey: string;
  travelMode: "driving" | "transit" | "walking" | "bicycling";
  travelBufferMinutes: number;
  googleServiceAccountKeyPath?: string;
  googleServiceAccountKeyJson?: string;
  googleCalendarId: string;
  workingHours: WorkingHoursConfig;
  slotDurationMinutes: number;
  alternativeSearchDays: number;
  maxAlternatives: number;
};

function loadConfig(): AppConfig {
  const parsed = envSchema.safeParse(process.env);
  if (!parsed.success) {
    const issues = parsed.error.issues
      .map((issue) => `- ${issue.path.join(".")}: ${issue.message}`)
      .join("\n");
    throw new Error(`環境変数の設定が不正です:\n${issues}`);
  }

  const env = parsed.data;

  if (!env.GOOGLE_SERVICE_ACCOUNT_KEY_PATH && !env.GOOGLE_SERVICE_ACCOUNT_KEY_JSON) {
    throw new Error(
      "GOOGLE_SERVICE_ACCOUNT_KEY_PATH か GOOGLE_SERVICE_ACCOUNT_KEY_JSON のいずれかを設定してください"
    );
  }

  return {
    port: env.PORT,
    webhookSharedSecret: env.WEBHOOK_SHARED_SECRET,
    timezone: env.TIMEZONE,
    baseOfficeAddress: env.BASE_OFFICE_ADDRESS,
    googleMapsApiKey: env.GOOGLE_MAPS_API_KEY,
    travelMode: env.TRAVEL_MODE,
    travelBufferMinutes: env.TRAVEL_BUFFER_MINUTES,
    googleServiceAccountKeyPath: env.GOOGLE_SERVICE_ACCOUNT_KEY_PATH,
    googleServiceAccountKeyJson: env.GOOGLE_SERVICE_ACCOUNT_KEY_JSON,
    googleCalendarId: env.GOOGLE_CALENDAR_ID,
    workingHours: {
      start: env.WORK_START,
      end: env.WORK_END,
      days: env.WORK_DAYS,
    },
    slotDurationMinutes: env.SLOT_DURATION_MINUTES,
    alternativeSearchDays: env.ALTERNATIVE_SEARCH_DAYS,
    maxAlternatives: env.MAX_ALTERNATIVES,
  };
}

let cachedConfig: AppConfig | undefined;

export function getConfig(): AppConfig {
  if (!cachedConfig) {
    cachedConfig = loadConfig();
  }
  return cachedConfig;
}
