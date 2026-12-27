import type { BirthdayRecord } from "@wishora/shared";

export interface BirthdayBackup {
  upsert(record: BirthdayRecord): Promise<void>;
  remove(id: string): Promise<void>;
}
