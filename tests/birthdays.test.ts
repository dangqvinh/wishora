import { beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import type { BirthdayRecord } from "@wishora/shared";
import { createSessionToken } from "../server/src/auth/session.js";
import { cookieName } from "../server/src/auth/session.js";
import { createApp } from "../server/src/app.js";
import type {
  BirthdayRepository,
  ReplaceResult,
} from "../server/src/repositories/birthday-repository.js";
import type { BirthdayBackup } from "../server/src/repositories/birthday-backup.js";

const sessionSecret = "test-session-secret-with-at-least-32-characters";
const appOrigin = "http://localhost:5173";
const birthdayInput = {
  id: "75ce5268-d670-4f36-a1f9-a67e3ef65ed4",
  full_name: "Minh Anh",
  birth_day: 29,
  birth_month: 2,
  birth_year: null,
  relationship: "Bạn thân",
  note: "Thích hoa hướng dương",
};

class FakeBirthdayRepository implements BirthdayRepository {
  private readonly records = new Map<string, BirthdayRecord>();

  async list() {
    return [...this.records.values()];
  }

  async findById(id: string) {
    return this.records.get(id) ?? null;
  }

  async insert(record: BirthdayRecord) {
    if (this.records.has(record.id)) return false;
    this.records.set(record.id, record);
    return true;
  }

  async remove(id: string, expectedUpdatedAt: string) {
    const current = this.records.get(id);
    if (!current) return "missing" as const;
    if (current.updated_at !== expectedUpdatedAt) return "stale" as const;
    this.records.delete(id);
    return "deleted" as const;
  }

  async replace(
    record: BirthdayRecord,
    expectedUpdatedAt: string,
  ): Promise<ReplaceResult> {
    const current = this.records.get(record.id);
    if (!current) return "missing";
    if (current.updated_at !== expectedUpdatedAt) return "stale";
    this.records.set(record.id, record);
    return "updated";
  }
}

describe("Birthday API", () => {
  let repository: FakeBirthdayRepository;
  let app: ReturnType<typeof createApp>;
  let sessionCookie: string;

  beforeEach(async () => {
    repository = new FakeBirthdayRepository();
    app = createApp({
      googleClientId: "wishora-test-client",
      sessionSecret,
      sessionMaxAgeSeconds: 3600,
      allowedEmails: new Set(["owner@example.com"]),
      appOrigin,
      birthdayRepository: repository,
      verifyGoogleToken: async () => null,
    });
    const token = await createSessionToken(
      { email: "owner@example.com", sub: "google-user-1" },
      sessionSecret,
      3600,
    );
    sessionCookie = `${cookieName}=${token}`;
  });

  it("requires a valid session for birthday data", async () => {
    const response = await request(app).get("/api/birthdays");

    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe("unauthorized");
  });

  it("creates with a client UUID and returns the same row for an identical retry", async () => {
    const first = await request(app)
      .post("/api/birthdays")
      .set("Cookie", sessionCookie)
      .set("Origin", appOrigin)
      .send(birthdayInput);
    const retry = await request(app)
      .post("/api/birthdays")
      .set("Cookie", sessionCookie)
      .set("Origin", appOrigin)
      .send(birthdayInput);

    expect(first.status).toBe(201);
    expect(first.body.birthday.id).toBe(birthdayInput.id);
    expect(first.body.birthday).not.toHaveProperty("version");
    expect(first.body.birthday).not.toHaveProperty("row_hash");
    expect(retry.status).toBe(200);
    expect(retry.body.birthday).toEqual(first.body.birthday);

    const conflict = await request(app)
      .post("/api/birthdays")
      .set("Cookie", sessionCookie)
      .set("Origin", appOrigin)
      .send({ ...birthdayInput, full_name: "Người khác" });
    expect(conflict.status).toBe(409);
    expect(conflict.body.error.code).toBe("id_conflict");
  });

  it("backs up successful mutations without making Supabase failures affect Sheets", async () => {
    const backups: BirthdayRecord[] = [];
    const successfulBackup: BirthdayBackup = {
      async upsert(record) {
        backups.push(record);
      },
      async remove() {},
    };
    const successApp = createApp({
      googleClientId: "wishora-test-client",
      sessionSecret,
      sessionMaxAgeSeconds: 3600,
      allowedEmails: new Set(["owner@example.com"]),
      appOrigin,
      birthdayRepository: repository,
      birthdayBackup: successfulBackup,
      verifyGoogleToken: async () => null,
    });

    const success = await request(successApp)
      .post("/api/birthdays")
      .set("Cookie", sessionCookie)
      .set("Origin", appOrigin)
      .send(birthdayInput);

    expect(success.status).toBe(201);
    expect(backups).toHaveLength(1);
    expect(backups[0]?.id).toBe(birthdayInput.id);

    const failingRepository = new FakeBirthdayRepository();
    const failingBackup: BirthdayBackup = {
      async upsert() {
        throw new Error("Supabase unavailable");
      },
      async remove() {
        throw new Error("Supabase unavailable");
      },
    };
    const failingApp = createApp({
      googleClientId: "wishora-test-client",
      sessionSecret,
      sessionMaxAgeSeconds: 3600,
      allowedEmails: new Set(["owner@example.com"]),
      appOrigin,
      birthdayRepository: failingRepository,
      birthdayBackup: failingBackup,
      verifyGoogleToken: async () => null,
    });

    const failure = await request(failingApp)
      .post("/api/birthdays")
      .set("Cookie", sessionCookie)
      .set("Origin", appOrigin)
      .send({ ...birthdayInput, id: "75ce5268-d670-4f36-a1f9-a67e3ef65ed4" });

    expect(failure.status).toBe(201);
  });

  it("rejects stale timestamps and treats a repeated update as idempotent", async () => {
    const created = await request(app)
      .post("/api/birthdays")
      .set("Cookie", sessionCookie)
      .set("Origin", appOrigin)
      .send(birthdayInput);
    const id = created.body.birthday.id as string;

    const stale = await request(app)
      .patch(`/api/birthdays/${id}`)
      .set("Cookie", sessionCookie)
      .set("Origin", appOrigin)
      .send({ updated_at: "2020-01-01T00:00:00.000Z", note: "Nội dung mới" });
    expect(stale.status).toBe(409);
    expect(stale.body.error.code).toBe("version_conflict");

    const update = await request(app)
      .patch(`/api/birthdays/${id}`)
      .set("Cookie", sessionCookie)
      .set("Origin", appOrigin)
      .send({
        updated_at: created.body.birthday.updated_at,
        note: "Đã cập nhật",
      });
    const repeated = await request(app)
      .patch(`/api/birthdays/${id}`)
      .set("Cookie", sessionCookie)
      .set("Origin", appOrigin)
      .send({
        updated_at: created.body.birthday.updated_at,
        note: "Đã cập nhật",
      });

    expect(update.status).toBe(200);
    expect(update.body.birthday.updated_at).not.toBe(
      created.body.birthday.updated_at,
    );
    expect(update.body.birthday).not.toHaveProperty("version");
    expect(update.body.birthday).not.toHaveProperty("row_hash");
    expect(repeated.status).toBe(200);
    expect(repeated.body.birthday).toEqual(update.body.birthday);
  });

  it("accepts leap day without a year and rejects impossible dates", async () => {
    const valid = await request(app)
      .post("/api/birthdays")
      .set("Cookie", sessionCookie)
      .set("Origin", appOrigin)
      .send(birthdayInput);
    const invalid = await request(app)
      .post("/api/birthdays")
      .set("Cookie", sessionCookie)
      .set("Origin", appOrigin)
      .send({
        ...birthdayInput,
        id: "1c153f19-5fbb-4574-9e6b-e80b1a065fa5",
        birth_year: 2023,
      });

    expect(valid.status).toBe(201);
    expect(invalid.status).toBe(400);
    expect(invalid.body.error.code).toBe("invalid_request");
  });

  it("hard-deletes the row and hides it from subsequent list calls", async () => {
    const created = await request(app)
      .post("/api/birthdays")
      .set("Cookie", sessionCookie)
      .set("Origin", appOrigin)
      .send(birthdayInput);
    const id = created.body.birthday.id as string;
    const deleted = await request(app)
      .delete(`/api/birthdays/${id}`)
      .set("Cookie", sessionCookie)
      .set("Origin", appOrigin)
      .send({ updated_at: created.body.birthday.updated_at });
    const repeated = await request(app)
      .delete(`/api/birthdays/${id}`)
      .set("Cookie", sessionCookie)
      .set("Origin", appOrigin)
      .send({ updated_at: created.body.birthday.updated_at });
    const list = await request(app)
      .get("/api/birthdays")
      .set("Cookie", sessionCookie);

    expect(deleted.status).toBe(200);
    expect(deleted.body.birthday.id).toBe(id);
    expect(repeated.status).toBe(404);
    expect(list.body.birthdays).toEqual([]);
  });
});
