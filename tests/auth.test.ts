import { describe, expect, it } from "vitest";
import request from "supertest";
import { createApp } from "../server/src/app.js";

const config = {
  googleClientId: "wishora-test-client",
  sessionSecret: "test-session-secret-with-at-least-32-characters",
  sessionMaxAgeSeconds: 3600,
  allowedEmails: new Set(["owner@example.com"]),
  appOrigin: "http://localhost:5173",
  verifyGoogleToken: async (token: string) => {
    if (token !== "valid-token" && token !== "blocked-token") return null;
    return {
      sub: "google-user-1",
      email:
        token === "valid-token" ? "owner@example.com" : "other@example.com",
      email_verified: true,
      name: "Wishora Owner",
    };
  },
};

describe("Google authentication API", () => {
  it("accepts both local loopback origins", async () => {
    const response = await request(createApp(config))
      .post("/api/auth/google")
      .set("Origin", "http://127.0.0.1:5173")
      .send({ credential: "invalid-token" });

    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe("invalid_google_token");
  });

  it("does not allow local loopback origins for a production origin", async () => {
    const response = await request(
      createApp({ ...config, appOrigin: "https://wishora.example.com" }),
    )
      .post("/api/auth/google")
      .set("Origin", "http://127.0.0.1:5173")
      .send({ credential: "valid-token" });

    expect(response.status).toBe(403);
    expect(response.body.error.code).toBe("origin_not_allowed");
  });

  it("rejects invalid Google credentials with the standard error shape", async () => {
    const response = await request(createApp(config))
      .post("/api/auth/google")
      .set("Origin", config.appOrigin)
      .send({ credential: "invalid-token" });

    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe("invalid_google_token");
    expect(response.body.error.message).toEqual(expect.any(String));
  });

  it("only creates a session for an allowed email", async () => {
    const response = await request(createApp(config))
      .post("/api/auth/google")
      .set("Origin", config.appOrigin)
      .send({ credential: "blocked-token" });

    expect(response.status).toBe(403);
    expect(response.body.error.code).toBe("email_not_allowed");
    expect(response.headers["set-cookie"]).toBeUndefined();
  });

  it("creates an httpOnly secure cookie and authenticates the session", async () => {
    const app = createApp(config);
    const login = await request(app)
      .post("/api/auth/google")
      .set("Origin", config.appOrigin)
      .send({ credential: "valid-token" });
    const setCookie = login.headers["set-cookie"]?.[0];
    const cookie = setCookie?.split(";")[0];

    expect(login.status).toBe(200);
    expect(setCookie).toContain("HttpOnly");
    expect(setCookie).toContain("Secure");
    expect(cookie).toContain("wishora_session=");

    const currentUser = await request(app)
      .get("/api/auth/me")
      .set("Cookie", cookie ?? "");
    expect(currentUser.status).toBe(200);
    expect(currentUser.body.user).toEqual({ email: "owner@example.com" });
  });

  it("rejects state-changing requests from an untrusted origin", async () => {
    const response = await request(createApp(config))
      .post("/api/auth/logout")
      .set("Origin", "https://attacker.example");

    expect(response.status).toBe(403);
    expect(response.body.error.code).toBe("origin_not_allowed");
  });
});
