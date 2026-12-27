import {
  birthdayFieldsSchema,
  type BirthdayCreate,
  type BirthdayInput,
  type BirthdayRecord,
  type BirthdayUpdate,
} from "@wishora/shared";
import { HttpError } from "../errors/http-error.js";
import type { BirthdayRepository } from "../repositories/birthday-repository.js";
import type { BirthdayBackup } from "../repositories/birthday-backup.js";
import { hashBirthday } from "./birthday-hash.js";

function contentOf(record: BirthdayRecord): BirthdayInput {
  return {
    full_name: record.full_name,
    birth_day: record.birth_day,
    birth_month: record.birth_month,
    birth_year: record.birth_year,
    relationship: record.relationship,
    note: record.note,
  };
}

function sameContent(left: BirthdayRecord, right: BirthdayInput): boolean {
  const normalizedLeft = birthdayFieldsSchema.parse(contentOf(left));
  const normalizedRight = birthdayFieldsSchema.parse(right);
  return JSON.stringify(normalizedLeft) === JSON.stringify(normalizedRight);
}

async function bestEffortBackup(
  backup: BirthdayBackup | undefined,
  record: BirthdayRecord,
): Promise<void> {
  if (!backup) return;
  try {
    await backup.upsert(record);
  } catch (error) {
    console.warn(
      "Supabase birthday backup failed:",
      error instanceof Error ? error.message : String(error),
    );
  }
}

function markPending(record: BirthdayRecord): BirthdayRecord {
  return {
    ...record,
    row_hash: hashBirthday(record),
    sync_status: "pending",
    retry_count: 0,
    last_attempt_at: null,
    sync_error: null,
  };
}

export async function listBirthdays(
  repository: BirthdayRepository,
): Promise<BirthdayRecord[]> {
  return (await repository.list()).filter(
    (record) => record.deleted_at === null,
  );
}

export async function createBirthday(
  repository: BirthdayRepository,
  input: BirthdayCreate,
  backup?: BirthdayBackup,
): Promise<{ birthday: BirthdayRecord; created: boolean }> {
  const { id, ...rawFields } = input;
  const fields = birthdayFieldsSchema.parse(rawFields);
  const existing = await repository.findById(id);
  if (existing) {
    if (!sameContent(existing, fields)) {
      throw new HttpError(
        409,
        "id_conflict",
        "ID này đã tồn tại với nội dung khác.",
      );
    }
    await bestEffortBackup(backup, existing);
    return { birthday: existing, created: false };
  }

  const now = new Date().toISOString();
  const birthday: BirthdayRecord = markPending({
    ...fields,
    id,
    created_at: now,
    updated_at: now,
    deleted_at: null,
    version: 1,
    row_hash: "",
    synced_hash: null,
    sync_status: "pending",
    retry_count: 0,
    last_attempt_at: null,
    last_synced_at: null,
    sync_error: null,
  });

  if (await repository.insert(birthday)) {
    await bestEffortBackup(backup, birthday);
    return { birthday, created: true };
  }

  const raced = await repository.findById(id);
  if (raced && sameContent(raced, fields)) {
    await bestEffortBackup(backup, raced);
    return { birthday: raced, created: false };
  }
  throw new HttpError(
    409,
    "id_conflict",
    "ID này đã tồn tại với nội dung khác.",
  );
}

export async function updateBirthday(
  repository: BirthdayRepository,
  id: string,
  update: BirthdayUpdate,
  backup?: BirthdayBackup,
): Promise<BirthdayRecord> {
  const current = await repository.findById(id);
  if (!current || current.deleted_at !== null) {
    throw new HttpError(404, "not_found", "Không tìm thấy sinh nhật này.");
  }

  const { version, ...changes } = update;
  const nextFields = birthdayFieldsSchema.parse({
    ...contentOf(current),
    ...changes,
  });
  if (sameContent(current, nextFields)) {
    await bestEffortBackup(backup, current);
    return current;
  }
  if (current.version !== version) {
    throw new HttpError(
      409,
      "version_conflict",
      "Dữ liệu đã thay đổi. Hãy tải lại rồi thử lại.",
    );
  }

  const next = markPending({
    ...current,
    ...nextFields,
    updated_at: new Date().toISOString(),
    version: current.version + 1,
  });
  const result = await repository.replace(next, current.version);
  if (result === "updated") {
    await bestEffortBackup(backup, next);
    return next;
  }
  if (result === "missing") {
    throw new HttpError(404, "not_found", "Không tìm thấy sinh nhật này.");
  }

  const latest = await repository.findById(id);
  if (latest && latest.deleted_at === null && sameContent(latest, nextFields)) {
    await bestEffortBackup(backup, latest);
    return latest;
  }
  throw new HttpError(
    409,
    "version_conflict",
    "Dữ liệu đã thay đổi. Hãy tải lại rồi thử lại.",
  );
}

export async function deleteBirthday(
  repository: BirthdayRepository,
  id: string,
  version: number,
  backup?: BirthdayBackup,
): Promise<BirthdayRecord> {
  const current = await repository.findById(id);
  if (!current) {
    throw new HttpError(404, "not_found", "Không tìm thấy sinh nhật này.");
  }
  if (current.deleted_at !== null) {
    await bestEffortBackup(backup, current);
    return current;
  }
  if (current.version !== version) {
    throw new HttpError(
      409,
      "version_conflict",
      "Dữ liệu đã thay đổi. Hãy tải lại rồi thử lại.",
    );
  }

  const deleted = markPending({
    ...current,
    updated_at: new Date().toISOString(),
    deleted_at: new Date().toISOString(),
    version: current.version + 1,
  });
  const result = await repository.replace(deleted, current.version);
  if (result === "updated") {
    await bestEffortBackup(backup, deleted);
    return deleted;
  }
  if (result === "missing") {
    throw new HttpError(404, "not_found", "Không tìm thấy sinh nhật này.");
  }

  const latest = await repository.findById(id);
  if (latest?.deleted_at !== null && latest) {
    await bestEffortBackup(backup, latest);
    return latest;
  }
  throw new HttpError(
    409,
    "version_conflict",
    "Dữ liệu đã thay đổi. Hãy tải lại rồi thử lại.",
  );
}
