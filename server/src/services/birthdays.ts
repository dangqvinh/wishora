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

function nextUpdatedAt(previous: string): string {
  const now = Date.now();
  return new Date(Math.max(now, Date.parse(previous) + 1)).toISOString();
}

async function bestEffortDelete(
  backup: BirthdayBackup | undefined,
  id: string,
): Promise<void> {
  if (!backup) return;
  try {
    await backup.remove(id);
  } catch (error) {
    console.warn(
      "Supabase birthday delete backup failed:",
      error instanceof Error ? error.message : String(error),
    );
  }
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
  const birthday: BirthdayRecord = {
    ...fields,
    id,
    created_at: now,
    updated_at: now,
    deleted_at: null,
  };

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

  const { updated_at: expectedUpdatedAt, ...changes } = update;
  const nextFields = birthdayFieldsSchema.parse({
    ...contentOf(current),
    ...changes,
  });
  if (sameContent(current, nextFields)) {
    await bestEffortBackup(backup, current);
    return current;
  }
  if (current.updated_at !== expectedUpdatedAt) {
    throw new HttpError(
      409,
      "version_conflict",
      "Dữ liệu đã thay đổi. Hãy tải lại rồi thử lại.",
    );
  }

  const next: BirthdayRecord = {
    ...current,
    ...nextFields,
    updated_at: nextUpdatedAt(current.updated_at),
  };
  const result = await repository.replace(next, expectedUpdatedAt);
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
  updatedAt: string,
  backup?: BirthdayBackup,
): Promise<BirthdayRecord> {
  const current = await repository.findById(id);
  if (!current) {
    throw new HttpError(404, "not_found", "Không tìm thấy sinh nhật này.");
  }
  if (current.updated_at !== updatedAt) {
    throw new HttpError(
      409,
      "version_conflict",
      "Dữ liệu đã thay đổi. Hãy tải lại rồi thử lại.",
    );
  }

  const result = await repository.remove(id, updatedAt);
  if (result === "deleted") {
    await bestEffortDelete(backup, id);
    return current;
  }
  if (result === "missing") {
    throw new HttpError(404, "not_found", "Không tìm thấy sinh nhật này.");
  }
  throw new HttpError(
    409,
    "version_conflict",
    "Dữ liệu đã thay đổi. Hãy tải lại rồi thử lại.",
  );
}
