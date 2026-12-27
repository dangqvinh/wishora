import type { BirthdayRecord } from "@wishora/shared";

export type ReminderLeadDays = 0 | 1 | 7;

export const reminderLeadDaysKey = "wishora-reminder-lead-days";
export const reminderSentKey = "wishora-reminder-sent";

export function getReminderLeadDays(): ReminderLeadDays {
  const value = Number(localStorage.getItem(reminderLeadDaysKey) ?? 1);
  return value === 0 || value === 7 ? value : 1;
}

export function setReminderLeadDays(days: ReminderLeadDays) {
  localStorage.setItem(reminderLeadDaysKey, String(days));
}

export function getUpcomingBirthdays(
  birthdays: BirthdayRecord[],
  leadDays: ReminderLeadDays,
  now = new Date(),
): BirthdayRecord[] {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());

  return birthdays.filter((birthday) => {
    let event = new Date(
      today.getFullYear(),
      birthday.birth_month - 1,
      birthday.birth_day,
    );
    if (event < today)
      event = new Date(
        today.getFullYear() + 1,
        birthday.birth_month - 1,
        birthday.birth_day,
      );

    const remaining = Math.round(
      (event.getTime() - today.getTime()) / 86_400_000,
    );
    return remaining >= 0 && remaining <= leadDays;
  });
}

export async function requestNotificationPermission(): Promise<NotificationPermission> {
  if (!("Notification" in window)) return "denied";
  if (Notification.permission !== "default") return Notification.permission;
  return Notification.requestPermission();
}

export function sendBirthdayReminders(
  birthdays: BirthdayRecord[],
  leadDays: ReminderLeadDays,
  now = new Date(),
): void {
  if (!("Notification" in window) || Notification.permission !== "granted")
    return;

  const dateKey = `${now.getFullYear()}-${now.getMonth() + 1}-${now.getDate()}`;
  const sent = new Set<string>(
    JSON.parse(localStorage.getItem(reminderSentKey) ?? "[]") as string[],
  );
  const upcoming = getUpcomingBirthdays(birthdays, leadDays, now);

  for (const birthday of upcoming) {
    const reminderKey = `${dateKey}:${birthday.id}:${leadDays}`;
    if (sent.has(reminderKey)) continue;

    new Notification(
      birthday.birth_day === now.getDate() &&
        birthday.birth_month === now.getMonth() + 1
        ? `Hôm nay là sinh nhật ${birthday.full_name}`
        : `Sắp đến sinh nhật ${birthday.full_name}`,
      {
        body: `${birthday.birth_day}/${birthday.birth_month}${birthday.birth_year ? ` (${birthday.birth_year})` : ""}`,
        icon: "/wishora-icon.svg",
        tag: `wishora-birthday-${birthday.id}-${dateKey}`,
      },
    );
    sent.add(reminderKey);
  }

  localStorage.setItem(reminderSentKey, JSON.stringify([...sent].slice(-500)));
}
