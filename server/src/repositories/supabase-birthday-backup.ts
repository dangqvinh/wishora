import { createClient } from "@supabase/supabase-js";
import type { BirthdayRecord } from "@wishora/shared";
import type { BirthdayBackup } from "./birthday-backup.js";

export interface SupabaseBirthdayBackupConfig {
  url: string;
  serviceRoleKey: string;
  tableName?: string;
}

export function createSupabaseBirthdayBackup(
  config: SupabaseBirthdayBackupConfig,
): BirthdayBackup {
  const client = createClient(config.url, config.serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const tableName = config.tableName ?? "birthdays";

  return {
    async upsert(record: BirthdayRecord): Promise<void> {
      const { error } = await client.from(tableName).upsert(record, {
        onConflict: "id",
      });
      if (error) throw new Error(error.message);
    },
    async remove(id: string): Promise<void> {
      const { error } = await client.from(tableName).delete().eq("id", id);
      if (error) throw new Error(error.message);
    },
  };
}
