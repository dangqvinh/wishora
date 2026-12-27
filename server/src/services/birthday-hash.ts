import { createHash } from "node:crypto";
import type { BirthdayRecord } from "@wishora/shared";

export function hashBirthday(
  record: Pick<
    BirthdayRecord,
    | "id"
    | "full_name"
    | "birth_day"
    | "birth_month"
    | "birth_year"
    | "relationship"
    | "note"
    | "deleted_at"
  >,
): string {
  const canonical = JSON.stringify([
    record.id.toLowerCase(),
    record.full_name.trim(),
    record.birth_day,
    record.birth_month,
    record.birth_year,
    record.relationship.trim(),
    record.note.trim(),
    record.deleted_at,
  ]);
  return createHash("sha256").update(canonical, "utf8").digest("hex");
}
