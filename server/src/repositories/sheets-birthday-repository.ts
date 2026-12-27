import { auth as googleAuthLibrary, sheets } from "@googleapis/sheets";
import { birthdayRecordSchema, type BirthdayRecord } from "@wishora/shared";
import { HttpError } from "../errors/http-error.js";
import type {
  BirthdayRepository,
  ReplaceResult,
} from "./birthday-repository.js";

const sheetName = "birthdays";
const sheetRange = "'birthdays'!A:R";
const headers = [
  "id",
  "full_name",
  "birth_day",
  "birth_month",
  "birth_year",
  "relationship",
  "note",
  "created_at",
  "updated_at",
  "deleted_at",
  "version",
  "row_hash",
  "synced_hash",
  "sync_status",
  "retry_count",
  "last_attempt_at",
  "last_synced_at",
  "sync_error",
] as const;

const headerAliases: Record<string, (typeof headers)[number]> = {
  ID: "id",
  "Họ và tên": "full_name",
  "Ngày sinh": "birth_day",
  "Tháng sinh": "birth_month",
  "Năm sinh": "birth_year",
  "Mối quan hệ": "relationship",
  "Ghi chú": "note",
  "Ngày tạo": "created_at",
  "Ngày cập nhật": "updated_at",
  "Ngày xóa": "deleted_at",
  "Phiên bản": "version",
  "Mã băm dòng": "row_hash",
  "Mã băm đồng bộ": "synced_hash",
  "Trạng thái đồng bộ": "sync_status",
  "Số lần thử": "retry_count",
  "Lần thử gần nhất": "last_attempt_at",
  "Lần đồng bộ gần nhất": "last_synced_at",
  "Lỗi đồng bộ": "sync_error",
};

const transientNetworkCodes = new Set([
  "ECONNABORTED",
  "ECONNRESET",
  "ETIMEDOUT",
  "EAI_AGAIN",
]);

interface SheetRow {
  record: BirthdayRecord;
  rowNumber: number;
}

interface SheetSnapshot {
  headers: string[];
  rows: SheetRow[];
}

export interface SheetsRepositoryConfig {
  spreadsheetId: string;
  serviceAccountEmail: string;
  privateKey: string;
}

function cellText(value: unknown): string {
  return value === null || value === undefined ? "" : String(value);
}

function blankToNull(value: unknown): string | null {
  const text = cellText(value).trim();
  return text === "" ? null : text;
}

function retryable(error: unknown): boolean {
  if (typeof error !== "object" || error === null) return false;
  const candidate = error as {
    code?: unknown;
    response?: { status?: unknown };
  };
  const status = candidate.response?.status;
  return (
    status === 429 ||
    (typeof status === "number" && status >= 500) ||
    (typeof candidate.code === "string" &&
      transientNetworkCodes.has(candidate.code))
  );
}

function wait(milliseconds: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

function unavailable(): HttpError {
  return new HttpError(
    503,
    "sheets_unavailable",
    "Không thể truy cập Google Sheets. Vui lòng thử lại sau.",
  );
}

function invalidSheet(code: string, message: string): HttpError {
  return new HttpError(503, code, message);
}

export function createSheetsBirthdayRepository(
  config: SheetsRepositoryConfig,
): BirthdayRepository {
  const auth = new googleAuthLibrary.GoogleAuth({
    credentials: {
      client_email: config.serviceAccountEmail,
      private_key: config.privateKey.replace(/\\n/g, "\n"),
    },
    scopes: ["https://www.googleapis.com/auth/spreadsheets"],
  });
  const api = sheets({ version: "v4", auth });

  async function retryRequest<T>(operation: () => Promise<T>): Promise<T> {
    for (let attempt = 0; attempt < 2; attempt += 1) {
      try {
        return await operation();
      } catch (error) {
        if (!retryable(error) || attempt === 1) throw unavailable();
        await wait(100 * 2 ** attempt);
      }
    }
    throw unavailable();
  }

  async function readSnapshot(): Promise<SheetSnapshot> {
    const response = await retryRequest(() =>
      api.spreadsheets.values.get({
        spreadsheetId: config.spreadsheetId,
        range: sheetRange,
        majorDimension: "ROWS",
        valueRenderOption: "UNFORMATTED_VALUE",
      }),
    );
    const values = response.data.values ?? [];
    const sheetHeaders = (values[0] ?? []).map((header) => {
      const displayHeader = cellText(header).trim();
      return headerAliases[displayHeader] ?? displayHeader;
    });
    const headerSet = new Set(sheetHeaders);
    if (
      sheetHeaders.length !== headers.length ||
      headerSet.size !== headers.length ||
      headers.some((header) => !headerSet.has(header))
    ) {
      throw invalidSheet(
        "invalid_sheet_header",
        "Tiêu đề tab birthdays không đúng cấu trúc yêu cầu.",
      );
    }

    const headerIndexes = new Map(
      sheetHeaders.map((header, index) => [header, index]),
    );
    const rows: SheetRow[] = [];
    const seenIds = new Set<string>();
    for (const [offset, valuesRow] of values.slice(1).entries()) {
      if (valuesRow.every((value) => cellText(value).trim() === "")) continue;
      const get = (header: (typeof headers)[number]) =>
        valuesRow[headerIndexes.get(header)!];
      const birthYearText = blankToNull(get("birth_year"));
      const recordInput = {
        id: cellText(get("id")).trim(),
        full_name: cellText(get("full_name")),
        birth_day: Number(get("birth_day")),
        birth_month: Number(get("birth_month")),
        birth_year: birthYearText === null ? null : Number(birthYearText),
        relationship: cellText(get("relationship")),
        note: cellText(get("note")),
        created_at: cellText(get("created_at")),
        updated_at: cellText(get("updated_at")),
        deleted_at: blankToNull(get("deleted_at")),
        version: Number(get("version")),
        row_hash: cellText(get("row_hash")),
        synced_hash: blankToNull(get("synced_hash")),
        sync_status: cellText(get("sync_status")),
        retry_count: Number(get("retry_count")),
        last_attempt_at: blankToNull(get("last_attempt_at")),
        last_synced_at: blankToNull(get("last_synced_at")),
        sync_error: blankToNull(get("sync_error")),
      };
      const parsed = birthdayRecordSchema.safeParse(recordInput);
      if (!parsed.success) {
        throw invalidSheet(
          "invalid_sheet_row",
          `Dữ liệu tại dòng ${offset + 2} không hợp lệ.`,
        );
      }
      if (seenIds.has(parsed.data.id)) {
        throw invalidSheet(
          "duplicate_sheet_id",
          "Google Sheets chứa ID sinh nhật trùng lặp.",
        );
      }
      seenIds.add(parsed.data.id);
      rows.push({ record: parsed.data, rowNumber: offset + 2 });
    }
    return { headers: sheetHeaders, rows };
  }

  function rowValues(
    record: BirthdayRecord,
    sheetHeaders: string[],
  ): unknown[] {
    const values: Record<(typeof headers)[number], string | number> = {
      id: record.id,
      full_name: record.full_name,
      birth_day: record.birth_day,
      birth_month: record.birth_month,
      birth_year: record.birth_year ?? "",
      relationship: record.relationship,
      note: record.note,
      created_at: record.created_at,
      updated_at: record.updated_at,
      deleted_at: record.deleted_at ?? "",
      version: record.version,
      row_hash: record.row_hash,
      synced_hash: record.synced_hash ?? "",
      sync_status: record.sync_status,
      retry_count: record.retry_count,
      last_attempt_at: record.last_attempt_at ?? "",
      last_synced_at: record.last_synced_at ?? "",
      sync_error: record.sync_error ?? "",
    };
    return sheetHeaders.map((header) => {
      const normalizedHeader = headerAliases[header.trim()] ?? header;
      return values[normalizedHeader as (typeof headers)[number]];
    });
  }

  async function append(record: BirthdayRecord, sheetHeaders: string[]) {
    await api.spreadsheets.values.append({
      spreadsheetId: config.spreadsheetId,
      range: sheetRange,
      valueInputOption: "RAW",
      insertDataOption: "INSERT_ROWS",
      requestBody: {
        majorDimension: "ROWS",
        values: [rowValues(record, sheetHeaders)],
      },
    });
  }

  async function updateRow(
    record: BirthdayRecord,
    rowNumber: number,
    sheetHeaders: string[],
  ) {
    await api.spreadsheets.values.update({
      spreadsheetId: config.spreadsheetId,
      range: `'${sheetName}'!A${rowNumber}:R${rowNumber}`,
      valueInputOption: "RAW",
      requestBody: {
        majorDimension: "ROWS",
        values: [rowValues(record, sheetHeaders)],
      },
    });
  }

  return {
    async list() {
      const snapshot = await readSnapshot();
      return snapshot.rows.map(({ record }) => record);
    },

    async findById(id) {
      const snapshot = await readSnapshot();
      return (
        snapshot.rows.find(({ record }) => record.id === id)?.record ?? null
      );
    },

    async insert(record) {
      for (let attempt = 0; attempt < 2; attempt += 1) {
        const snapshot = await readSnapshot();
        if (snapshot.rows.some(({ record: row }) => row.id === record.id)) {
          return false;
        }
        try {
          await append(record, snapshot.headers);
          return true;
        } catch (error) {
          if (!retryable(error)) throw unavailable();
          const latest = await readSnapshot();
          if (latest.rows.some(({ record: row }) => row.id === record.id)) {
            return false;
          }
          if (attempt === 1) throw unavailable();
          await wait(100 * 2 ** attempt);
        }
      }
      throw unavailable();
    },

    async remove(
      id,
      expectedVersion,
    ): Promise<"deleted" | "missing" | "stale"> {
      for (let attempt = 0; attempt < 2; attempt += 1) {
        const snapshot = await readSnapshot();
        const current = snapshot.rows.find(({ record }) => record.id === id);
        if (!current) return "missing";
        if (current.record.version !== expectedVersion) return "stale";

        try {
          await api.spreadsheets.batchUpdate({
            spreadsheetId: config.spreadsheetId,
            requestBody: {
              requests: [
                {
                  deleteDimension: {
                    range: {
                      sheetId: await getBirthdaysSheetId(),
                      dimension: "ROWS",
                      startIndex: current.rowNumber - 1,
                      endIndex: current.rowNumber,
                    },
                  },
                },
              ],
            },
          });
          return "deleted";
        } catch (error) {
          if (!retryable(error)) throw unavailable();
          const latest = await readSnapshot();
          if (!latest.rows.some(({ record }) => record.id === id))
            return "deleted";
          if (attempt === 1) throw unavailable();
          await wait(100 * 2 ** attempt);
        }
      }
      return "stale";

      async function getBirthdaysSheetId(): Promise<number> {
        const metadata = await api.spreadsheets.get({
          spreadsheetId: config.spreadsheetId,
          fields: "sheets(properties(sheetId,title))",
        });
        const sheet = metadata.data.sheets?.find(
          (item) => item.properties?.title === sheetName,
        );
        if (typeof sheet?.properties?.sheetId !== "number") {
          throw unavailable();
        }
        return sheet.properties.sheetId;
      }
    },

    async replace(record, expectedVersion): Promise<ReplaceResult> {
      for (let attempt = 0; attempt < 2; attempt += 1) {
        const snapshot = await readSnapshot();
        const current = snapshot.rows.find(
          ({ record: row }) => row.id === record.id,
        );
        if (!current) return "missing";
        if (current.record.version !== expectedVersion) return "stale";

        try {
          await updateRow(record, current.rowNumber, snapshot.headers);
          return "updated";
        } catch (error) {
          if (!retryable(error)) throw unavailable();
          const latest = await readSnapshot();
          const persisted = latest.rows.find(
            ({ record: row }) => row.id === record.id,
          );
          if (
            persisted?.record.version === record.version &&
            persisted.record.row_hash === record.row_hash
          ) {
            return "updated";
          }
          if (!persisted) return "missing";
          if (persisted.record.version !== expectedVersion) return "stale";
          if (attempt === 1) throw unavailable();
          await wait(100 * 2 ** attempt);
        }
      }
      throw unavailable();
    },
  };
}
