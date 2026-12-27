import dotenv from "dotenv";
import { resolve } from "node:path";
import { createApp } from "./app.js";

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
const sessionMaxAge = Number(process.env.SESSION_MAX_AGE_SECONDS ?? "43200");
if (!Number.isInteger(sessionMaxAge) || sessionMaxAge < 60) {
  throw new Error("SESSION_MAX_AGE_SECONDS must be an integer of at least 60");
}

const app = createApp({
  googleClientId: required("GOOGLE_CLIENT_ID"),
  sessionSecret: required("SESSION_SECRET"),
  sessionMaxAgeSeconds: sessionMaxAge,
  allowedEmails,
  appOrigin: required("APP_ORIGIN"),
});

if (process.env.VERCEL !== "1") {
  const port = Number(process.env.PORT ?? "3000");
  app.listen(port, "127.0.0.1", () => {
    console.info(`Wishora API listening on http://127.0.0.1:${port}`);
  });
}

export default app;
