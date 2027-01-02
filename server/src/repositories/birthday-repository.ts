import type { BirthdayRecord } from "@wishora/shared";

export type ReplaceResult = "updated" | "missing" | "stale";
export type DeleteResult = "deleted" | "missing" | "stale";

export interface BirthdayRepository {
  list(): Promise<BirthdayRecord[]>;
  findById(id: string): Promise<BirthdayRecord | null>;
  insert(record: BirthdayRecord): Promise<boolean>;
  replace(
    record: BirthdayRecord,
    expectedUpdatedAt: string,
  ): Promise<ReplaceResult>;
  remove(id: string, expectedUpdatedAt: string): Promise<DeleteResult>;
}
