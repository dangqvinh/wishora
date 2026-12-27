import dotenv from "dotenv";
import { resolve } from "node:path";
import { createApp } from "./app.js";
import { createSheetsBirthdayRepository } from "./repositories/sheets-birthday-repository.js";
import { createSupabaseBirthdayBackup } from "./repositories/supabase-birthday-backup.js";

dotenv.config();
dotenv.config({ path: resolve(process.cwd(), "../.env") });

function required(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
}

const allowedEmails = new Set(
  required("ALLOWED_EMAILS")
    .split(",")
    .map((email) => email.trim().toLowerCase())
    .filter(Boolean),
);
const sheetsConfig = {
  spreadsheetId: process.env.GOOGLE_SHEETS_SPREADSHEET_ID?.trim(),
  serviceAccountEmail: process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL?.trim(),
  privateKey: process.env.GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY?.trim(),
};
const hasSheetsConfig = Object.values(sheetsConfig).some(Boolean);
const hasCompleteSheetsConfig = Object.values(sheetsConfig).every(Boolean);
if (hasSheetsConfig && !hasCompleteSheetsConfig) {
  throw new Error("Google Sheets configuration is incomplete");
}
const supabaseUrl = process.env.SUPABASE_URL?.trim();
const supabaseServiceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
const hasSupabaseConfig = Boolean(supabaseUrl || supabaseServiceRoleKey);
if (hasSupabaseConfig && (!supabaseUrl || !supabaseServiceRoleKey)) {
  throw new Error("Supabase backup configuration is incomplete");
}
const birthdayBackup =
  supabaseUrl && supabaseServiceRoleKey
    ? createSupabaseBirthdayBackup({
        url: supabaseUrl,
        serviceRoleKey: supabaseServiceRoleKey,
      })
    : undefined;

const birthdayRepository = hasCompleteSheetsConfig
  ? createSheetsBirthdayRepository({
      spreadsheetId: sheetsConfig.spreadsheetId!,
      serviceAccountEmail: sheetsConfig.serviceAccountEmail!,
      privateKey: sheetsConfig.privateKey!,
    })
  : undefined;
const sessionMaxAge = Number(process.env.SESSION_MAX_AGE_SECONDS ?? "43200");
if (!Number.isInteger(sessionMaxAge) || sessionMaxAge < 60) {
  throw new Error("SESSION_MAX_AGE_SECONDS must be an integer of at least 60");
}

const app = createApp({
  googleClientId: required("GOOGLE_CLIENT_ID"),
  sessionSecret: required("SESSION_SECRET"),
  sessionMaxAgeSeconds: sessionMaxAge,
  allowedEmails,
  appOrigin: process.env.APP_ORIGIN?.trim() ?? "http://127.0.0.1:5173",
  birthdayRepository,
  birthdayBackup,
});

if (process.env.VERCEL !== "1") {
  const port = Number(process.env.PORT ?? "3000");
  app.listen(port, "127.0.0.1", () => {
    console.info(`Wishora API listening on http://127.0.0.1:${port}`);
  });
}

export default app;
