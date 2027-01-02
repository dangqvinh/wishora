import { auth as googleAuthLibrary } from "@googleapis/sheets";
import { rateLimit } from "express-rate-limit";
import express, {
  type ErrorRequestHandler,
  type RequestHandler,
} from "express";
import { parse, serialize } from "cookie";
import { googleCredentialSchema } from "@wishora/shared";
import {
  cookieName,
  createSessionToken,
  readSessionToken,
} from "./auth/session.js";
import type { BirthdayRepository } from "./repositories/birthday-repository.js";
import type { BirthdayBackup } from "./repositories/birthday-backup.js";
import { createBirthdayRouter } from "./routes/birthdays.js";
import { requireSession } from "./middleware/require-session.js";
import { HttpError } from "./errors/http-error.js";

interface GoogleIdentity {
  sub: string;
  email?: string;
  email_verified?: boolean;
  name?: string;
  picture?: string;
}

type GoogleVerifier = (
  token: string,
  audience: string,
) => Promise<GoogleIdentity | null>;

export interface AppConfig {
  googleClientId: string;
  sessionSecret: string;
  sessionMaxAgeSeconds: number;
  allowedEmails: Set<string>;
  appOrigin: string;
  birthdayRepository?: BirthdayRepository;
  birthdayBackup?: BirthdayBackup;
  verifyGoogleToken?: GoogleVerifier;
}

const apiError = (code: string, message: string) => ({
  error: { code, message },
});

function createGoogleVerifier(): GoogleVerifier {
  const client = new googleAuthLibrary.OAuth2();
  return async (token, audience) => {
    const ticket = await client.verifyIdToken({ idToken: token, audience });
    const payload = ticket.getPayload();
    return payload
      ? {
          sub: payload.sub,
          email: payload.email,
          email_verified: payload.email_verified,
          name: payload.name,
          picture: payload.picture,
        }
      : null;
  };
}

export function createApp(config: AppConfig) {
  if (config.sessionSecret.length < 32) {
    throw new Error("SESSION_SECRET must contain at least 32 characters");
  }
  if (config.allowedEmails.size === 0) {
    throw new Error("ALLOWED_EMAILS must contain at least one email address");
  }

  const app = express();
  const verifyGoogleToken = config.verifyGoogleToken ?? createGoogleVerifier();
  const configuredOrigin = new URL(config.appOrigin);
  const allowedOrigins = new Set([configuredOrigin.origin]);
  if (
    configuredOrigin.protocol === "http:" &&
    ["localhost", "127.0.0.1"].includes(configuredOrigin.hostname)
  ) {
    const alias = new URL(configuredOrigin);
    alias.hostname =
      configuredOrigin.hostname === "localhost" ? "127.0.0.1" : "localhost";
    allowedOrigins.add(alias.origin);
  }

  app.disable("x-powered-by");
  app.use(express.json({ limit: "16kb" }));
  app.use("/api", ((req, res, next) => {
    if (
      ["POST", "PUT", "PATCH", "DELETE"].includes(req.method) &&
      !allowedOrigins.has(req.get("origin") ?? "")
    ) {
      res
        .status(403)
        .json(apiError("origin_not_allowed", "Nguồn yêu cầu không được phép."));
      return;
    }
    next();
  }) satisfies RequestHandler);

  const loginLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 10,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    handler: (_req, res) => {
      res
        .status(429)
        .json(
          apiError(
            "rate_limited",
            "Bạn đã thử đăng nhập quá nhiều lần. Vui lòng thử lại sau.",
          ),
        );
    },
  });

  app.post("/api/auth/google", loginLimiter, async (req, res) => {
    const parsed = googleCredentialSchema.safeParse(req.body);
    if (!parsed.success) {
      res
        .status(400)
        .json(apiError("invalid_request", "Thông tin đăng nhập không hợp lệ."));
      return;
    }

    let identity: GoogleIdentity | null;
    try {
      identity = await verifyGoogleToken(
        parsed.data.credential,
        config.googleClientId,
      );
    } catch {
      res
        .status(401)
        .json(
          apiError(
            "invalid_google_token",
            "Không thể xác minh phiên đăng nhập Google.",
          ),
        );
      return;
    }

    const email = identity?.email?.trim().toLowerCase();
    if (
      !identity ||
      !email ||
      identity.email_verified !== true ||
      !identity.sub
    ) {
      res
        .status(401)
        .json(
          apiError(
            "invalid_google_token",
            "Tài khoản Google chưa được xác minh.",
          ),
        );
      return;
    }
    if (!config.allowedEmails.has(email)) {
      res
        .status(403)
        .json(
          apiError(
            "email_not_allowed",
            "Email này chưa được cấp quyền truy cập Wishora.",
          ),
        );
      return;
    }

    const token = await createSessionToken(
      { email, sub: identity.sub },
      config.sessionSecret,
      config.sessionMaxAgeSeconds,
    );
    res.setHeader(
      "Set-Cookie",
      serialize(cookieName, token, {
        httpOnly: true,
        secure: true,
        sameSite: "lax",
        path: "/api",
        maxAge: config.sessionMaxAgeSeconds,
      }),
    );
    res.status(200).json({
      user: {
        email,
        ...(identity.name ? { name: identity.name } : {}),
        ...(identity.picture ? { picture: identity.picture } : {}),
      },
    });
  });

  app.get("/api/auth/me", async (req, res) => {
    const token = parse(req.headers.cookie ?? "")[cookieName];
    const session = token
      ? await readSessionToken(token, config.sessionSecret)
      : null;
    if (!session || !config.allowedEmails.has(session.email)) {
      res
        .status(401)
        .json(apiError("unauthorized", "Vui lòng đăng nhập để tiếp tục."));
      return;
    }

    res.status(200).json({ user: { email: session.email } });
  });

  app.post("/api/auth/logout", (_req, res) => {
    res.setHeader(
      "Set-Cookie",
      serialize(cookieName, "", {
        httpOnly: true,
        secure: true,
        sameSite: "lax",
        path: "/api",
        expires: new Date(0),
      }),
    );
    res.status(204).end();
  });

  const requireBirthdaySession = requireSession(config);
  if (config.birthdayRepository) {
    app.use(
      "/api/birthdays",
      requireBirthdaySession,
      createBirthdayRouter(config.birthdayRepository, config.birthdayBackup),
    );
  } else {
    app.use("/api/birthdays", requireBirthdaySession, (_req, res) => {
      res
        .status(503)
        .json(
          apiError(
            "sheets_unavailable",
            "Kho dữ liệu sinh nhật chưa được cấu hình.",
          ),
        );
    });
  }

  app.use("/api", (_req, res) => {
    res
      .status(404)
      .json(apiError("not_found", "Không tìm thấy API được yêu cầu."));
  });

  const handleError: ErrorRequestHandler = (
    error: unknown,
    _req,
    res,
    next,
  ) => {
    if (res.headersSent) {
      next(error);
      return;
    }
    if (error instanceof HttpError) {
      res.status(error.status).json(apiError(error.code, error.message));
      return;
    }
    const status =
      typeof error === "object" &&
      error !== null &&
      "status" in error &&
      error.status === 400
        ? 400
        : 500;
    const code = status === 400 ? "invalid_request" : "internal_error";
    const message =
      status === 400
        ? "Nội dung yêu cầu không hợp lệ."
        : "Đã xảy ra lỗi máy chủ.";
    res.status(status).json(apiError(code, message));
  };
  app.use(handleError);

  return app;
}
