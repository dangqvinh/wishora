import type {
  BirthdayCreate,
  BirthdayRecord,
  BirthdayUpdate,
} from "@wishora/shared";
import { ApiError } from "./auth";

interface BirthdayListResponse {
  birthdays: BirthdayRecord[];
}

interface BirthdayResponse {
  birthday: BirthdayRecord;
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(path, {
    ...init,
    credentials: "include",
    headers: { "Content-Type": "application/json", ...init?.headers },
  });

  if (!response.ok) {
    const body = (await response.json().catch(() => null)) as {
      error?: { message?: string };
    } | null;
    throw new ApiError(
      body?.error?.message ?? "Không thể kết nối máy chủ.",
      response.status,
    );
  }

  return response.json() as Promise<T>;
}

export async function listBirthdays(): Promise<BirthdayRecord[]> {
  const result = await request<BirthdayListResponse>("/api/birthdays");
  return result.birthdays;
}

export async function createBirthday(
  input: Omit<BirthdayCreate, "id">,
): Promise<BirthdayRecord> {
  const result = await request<BirthdayResponse>("/api/birthdays", {
    method: "POST",
    body: JSON.stringify({ id: crypto.randomUUID(), ...input }),
  });
  return result.birthday;
}

export async function updateBirthday(
  id: string,
  input: BirthdayUpdate,
): Promise<BirthdayRecord> {
  const result = await request<BirthdayResponse>(`/api/birthdays/${id}`, {
    method: "PATCH",
    body: JSON.stringify(input),
  });
  return result.birthday;
}

export async function deleteBirthday(
  id: string,
  updatedAt: string,
): Promise<BirthdayRecord> {
  const result = await request<BirthdayResponse>(`/api/birthdays/${id}`, {
    method: "DELETE",
    body: JSON.stringify({ updated_at: updatedAt }),
  });
  return result.birthday;
}
