import type { RequestHandler } from "express";
import { parse } from "cookie";
import { cookieName, readSessionToken } from "../auth/session.js";

export interface SessionConfig {
  sessionSecret: string;
  allowedEmails: Set<string>;
}

export function requireSession(config: SessionConfig): RequestHandler {
  return async (req, res, next) => {
    const token = parse(req.headers.cookie ?? "")[cookieName];
    const session = token
      ? await readSessionToken(token, config.sessionSecret)
      : null;
    if (!session || !config.allowedEmails.has(session.email)) {
      res.status(401).json({
        error: {
          code: "unauthorized",
          message: "Vui lòng đăng nhập để tiếp tục.",
        },
      });
      return;
    }
    next();
  };
}
