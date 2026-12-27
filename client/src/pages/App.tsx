import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Navigate, Route, Routes, useNavigate } from "react-router-dom";
import { getCurrentUser, loginWithGoogle, logout } from "../api/auth";
import {
  createBirthday,
  deleteBirthday,
  listBirthdays,
  updateBirthday,
} from "../api/birthdays";
import type { BirthdayRecord, BirthdayUpdate } from "@wishora/shared";
import type { AuthUser } from "@wishora/shared";
import {
  getReminderLeadDays,
  requestNotificationPermission,
  sendBirthdayReminders,
  setReminderLeadDays,
  type ReminderLeadDays,
} from "../notifications";
import LoginPage from "./LoginPage";

const authKey = ["auth", "me"];

function useOnlineStatus() {
  const [isOnline, setIsOnline] = useState(navigator.onLine);

  useEffect(() => {
    const goOnline = () => setIsOnline(true);
    const goOffline = () => setIsOnline(false);
    window.addEventListener("online", goOnline);
    window.addEventListener("offline", goOffline);
    return () => {
      window.removeEventListener("online", goOnline);
      window.removeEventListener("offline", goOffline);
    };
  }, []);

  return isOnline;
}

function NetworkStatus() {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;
  return (
    <div className="network-status" role="status">
      Đang ngoại tuyến. Các thay đổi cần mạng để đồng bộ.
    </div>
  );
}

function LoadingScreen() {
  return (
    <main className="status-screen">
      <span className="loader" role="status" aria-label="Đang tải…" />
    </main>
  );
}

export default function App({
  googleConfigured,
}: {
  googleConfigured: boolean;
}) {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const userQuery = useQuery({ queryKey: authKey, queryFn: getCurrentUser });
  const loginMutation = useMutation({
    mutationFn: loginWithGoogle,
    onSuccess: (user) =>
      queryClient.setQueryData<AuthUser | null>(authKey, user),
  });
  const logoutMutation = useMutation({
    mutationFn: logout,
    onSuccess: () => {
      queryClient.setQueryData<AuthUser | null>(authKey, null);
      navigate("/login", { replace: true });
    },
  });

  if (userQuery.isPending) return <LoadingScreen />;
  if (userQuery.isError) {
    return (
      <main className="status-screen status-error">
        <p>Không thể kết nối Wishora.</p>
        <button
          className="text-button"
          onClick={() => void userQuery.refetch()}
        >
          Thử lại
        </button>
      </main>
    );
  }

  const user = userQuery.data;
  return (
    <>
      <NetworkStatus />
      <Routes>
        <Route
          path="/login"
          element={
            user ? (
              <Navigate to="/" replace />
            ) : (
              <LoginPage
                googleConfigured={googleConfigured}
                isSubmitting={loginMutation.isPending}
                error={loginMutation.error?.message}
                onCredential={(credential) => loginMutation.mutate(credential)}
              />
            )
          }
        />
        <Route
          path="/"
          element={
            user ? (
              <HomePage user={user} onLogout={() => logoutMutation.mutate()} />
            ) : (
              <Navigate to="/login" replace />
            )
          }
        />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </>
  );
}

function HomePage({
  user,
  onLogout,
}: {
  user: AuthUser;
  onLogout: () => void;
}) {
  const queryClient = useQueryClient();
  const birthdaysQuery = useQuery({
    queryKey: ["birthdays"],
    queryFn: listBirthdays,
  });
  const createMutation = useMutation({
    mutationFn: createBirthday,
    onSuccess: () =>
      void queryClient.invalidateQueries({ queryKey: ["birthdays"] }),
  });
  const updateMutation = useMutation({
    mutationFn: ({ id, input }: { id: string; input: BirthdayUpdate }) =>
      updateBirthday(id, { ...input, version: input.version }),
    onSuccess: () =>
      void queryClient.invalidateQueries({ queryKey: ["birthdays"] }),
  });
  const deleteMutation = useMutation({
    mutationFn: ({ id, version }: { id: string; version: number }) =>
      deleteBirthday(id, version),
    onSuccess: () =>
      void queryClient.invalidateQueries({ queryKey: ["birthdays"] }),
  });

  const [query, setQuery] = useState("");
  const [leadDays, setLeadDays] =
    useState<ReminderLeadDays>(getReminderLeadDays);
  const [notificationPermission, setNotificationPermission] =
    useState<NotificationPermission>(
      "Notification" in window ? Notification.permission : "denied",
    );
  const [editing, setEditing] = useState<BirthdayRecord | null>(null);
  const [deleting, setDeleting] = useState<BirthdayRecord | null>(null);

  useEffect(() => {
    if (notificationPermission !== "granted") return;
    sendBirthdayReminders(birthdaysQuery.data ?? [], leadDays);
  }, [birthdaysQuery.data, leadDays, notificationPermission]);

  const birthdays = birthdaysQuery.data ?? [];
  const filtered = birthdays.filter((birthday) =>
    `${birthday.full_name} ${birthday.relationship}`
      .toLowerCase()
      .includes(query.toLowerCase()),
  );

  return (
    <>
      <a className="skip-link" href="#birthday-content">
        Đi tới danh sách
      </a>
      <main className="home-screen" id="birthday-content">
        <header className="home-topline">
          <span className="wordmark" translate="no">
            Wishora
          </span>
          <div className="account-actions">
            <span className="account-email">{user.email}</span>
            <button className="text-button" onClick={onLogout}>
              Đăng xuất
            </button>
          </div>
        </header>

        <section className="birthday-workspace">
          <div className="birthday-heading">
            <div>
              <span className="eyebrow">SỔ SINH NHẬT</span>
              <h1>Những ngày đáng nhớ</h1>
            </div>
            <button
              className="primary-button"
              onClick={() => setEditing({} as BirthdayRecord)}
            >
              Thêm sinh nhật
            </button>
          </div>

          <section
            className="reminder-panel"
            aria-label="Cài đặt nhắc sinh nhật"
          >
            <div>
              <span className="eyebrow">NHẮC SINH NHẬT</span>
              <p>
                {notificationPermission === "granted"
                  ? "Thông báo đang bật."
                  : "Cho phép thông báo để nhận lời nhắc."}
              </p>
            </div>
            <label>
              <span>Nhắc trước</span>
              <select
                value={leadDays}
                onChange={(event) => {
                  const value = Number(event.target.value) as ReminderLeadDays;
                  setLeadDays(value);
                  setReminderLeadDays(value);
                }}
              >
                <option value={0}>Trong ngày</option>
                <option value={1}>1 ngày</option>
                <option value={7}>7 ngày</option>
              </select>
            </label>
            {notificationPermission !== "granted" ? (
              <button
                className="secondary-button"
                type="button"
                onClick={async () => {
                  setNotificationPermission(
                    await requestNotificationPermission(),
                  );
                }}
              >
                Bật thông báo
              </button>
            ) : null}
          </section>

          <label className="search-field">
            <span>Tìm tên hoặc mối quan hệ</span>
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Ví dụ: Minh, Gia đình"
            />
          </label>

          {birthdaysQuery.isPending ? (
            <div className="birthday-empty">
              <span className="loader" aria-label="Đang tải" />
            </div>
          ) : birthdaysQuery.isError ? (
            <div className="birthday-empty">
              <p>Không thể tải danh sách sinh nhật.</p>
              <button
                className="text-button"
                onClick={() => birthdaysQuery.refetch()}
              >
                Thử lại
              </button>
            </div>
          ) : filtered.length === 0 ? (
            <div className="birthday-empty">
              <p>
                {query
                  ? "Không tìm thấy sinh nhật phù hợp."
                  : "Chưa có sinh nhật nào."}
              </p>
            </div>
          ) : (
            <div className="birthday-grid">
              {filtered.map((birthday) => (
                <article className="birthday-card" key={birthday.id}>
                  <div className="birthday-date">
                    <strong>{birthday.birth_day}</strong>
                    <span>THÁNG {birthday.birth_month}</span>
                  </div>
                  <div className="birthday-info">
                    <h2>{birthday.full_name}</h2>
                    <p>{birthday.relationship}</p>
                    {birthday.birth_year ? (
                      <span>{birthday.birth_year}</span>
                    ) : (
                      <span>Năm sinh chưa rõ</span>
                    )}
                    {birthday.note ? (
                      <p className="birthday-note">{birthday.note}</p>
                    ) : null}
                  </div>
                  <div className="birthday-actions">
                    <button
                      className="icon-button"
                      onClick={() => setEditing(birthday)}
                      aria-label={`Sửa sinh nhật ${birthday.full_name}`}
                    >
                      Sửa
                    </button>
                    <button
                      className="icon-button danger"
                      onClick={() => setDeleting(birthday)}
                      aria-label={`Xóa sinh nhật ${birthday.full_name}`}
                    >
                      Xóa
                    </button>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      </main>

      {editing ? (
        <BirthdayForm
          record={editing.id ? editing : null}
          pending={createMutation.isPending || updateMutation.isPending}
          error={createMutation.error?.message ?? updateMutation.error?.message}
          onClose={() => setEditing(null)}
          onSubmit={(input) => {
            if (editing.id) {
              updateMutation.mutate(
                {
                  id: editing.id,
                  input: { ...input, version: editing.version },
                },
                { onSuccess: () => setEditing(null) },
              );
            } else {
              createMutation.mutate(input, {
                onSuccess: () => setEditing(null),
              });
            }
          }}
        />
      ) : null}

      {deleting ? (
        <div
          className="modal-backdrop"
          role="presentation"
          onMouseDown={(event) =>
            event.currentTarget === event.target && setDeleting(null)
          }
        >
          <section
            className="confirm-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="delete-title"
          >
            <span className="eyebrow">XÁC NHẬN</span>
            <h2 id="delete-title">Xóa {deleting.full_name}?</h2>
            <p>Thông tin này sẽ được ẩn khỏi danh sách.</p>
            {deleteMutation.error ? (
              <p className="form-error">{deleteMutation.error.message}</p>
            ) : null}
            <div className="modal-actions">
              <button
                className="secondary-button"
                onClick={() => setDeleting(null)}
              >
                Hủy
              </button>
              <button
                className="danger-button"
                disabled={deleteMutation.isPending}
                onClick={() =>
                  deleteMutation.mutate(
                    { id: deleting.id, version: deleting.version },
                    { onSuccess: () => setDeleting(null) },
                  )
                }
              >
                Xóa
              </button>
            </div>
          </section>
        </div>
      ) : null}
    </>
  );
}

function BirthdayForm({
  record,
  pending,
  error,
  onClose,
  onSubmit,
}: {
  record: BirthdayRecord | null;
  pending: boolean;
  error?: string;
  onClose: () => void;
  onSubmit: (input: Parameters<typeof createBirthday>[0]) => void;
}) {
  const [fullName, setFullName] = useState(record?.full_name ?? "");
  const [birthDay, setBirthDay] = useState(record?.birth_day ?? 1);
  const [birthMonth, setBirthMonth] = useState(record?.birth_month ?? 1);
  const [birthYear, setBirthYear] = useState(
    record?.birth_year?.toString() ?? "",
  );
  const [relationship, setRelationship] = useState(record?.relationship ?? "");
  const [note, setNote] = useState(record?.note ?? "");

  return (
    <div
      className="modal-backdrop"
      role="presentation"
      onMouseDown={(event) => event.currentTarget === event.target && onClose()}
    >
      <section
        className="birthday-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="birthday-form-title"
      >
        <div className="modal-heading">
          <div>
            <span className="eyebrow">{record ? "CHỈNH SỬA" : "THÊM MỚI"}</span>
            <h2 id="birthday-form-title">Sinh nhật</h2>
          </div>
          <button className="icon-button" onClick={onClose} aria-label="Đóng">
            Đóng
          </button>
        </div>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            onSubmit({
              full_name: fullName.trim(),
              birth_day: birthDay,
              birth_month: birthMonth,
              birth_year: birthYear ? Number(birthYear) : null,
              relationship: relationship.trim(),
              note: note.trim(),
            });
          }}
        >
          <div className="form-grid">
            <label>
              <span>Họ và tên</span>
              <input
                required
                maxLength={120}
                value={fullName}
                onChange={(event) => setFullName(event.target.value)}
              />
            </label>
            <label>
              <span>Mối quan hệ</span>
              <input
                required
                maxLength={80}
                value={relationship}
                onChange={(event) => setRelationship(event.target.value)}
              />
            </label>
          </div>
          <fieldset>
            <legend>Ngày sinh</legend>
            <div className="date-grid">
              <label>
                <span>Ngày</span>
                <input
                  required
                  type="number"
                  min="1"
                  max="31"
                  value={birthDay}
                  onChange={(event) => setBirthDay(Number(event.target.value))}
                />
              </label>
              <label>
                <span>Tháng</span>
                <input
                  required
                  type="number"
                  min="1"
                  max="12"
                  value={birthMonth}
                  onChange={(event) =>
                    setBirthMonth(Number(event.target.value))
                  }
                />
              </label>
              <label>
                <span>Năm</span>
                <input
                  type="number"
                  min="1"
                  max="9999"
                  value={birthYear}
                  onChange={(event) => setBirthYear(event.target.value)}
                />
              </label>
            </div>
          </fieldset>
          <label>
            <span>Ghi chú</span>
            <textarea
              maxLength={2000}
              rows={3}
              value={note}
              onChange={(event) => setNote(event.target.value)}
            />
          </label>
          {error ? (
            <p className="form-error" role="alert">
              {error}
            </p>
          ) : null}
          <div className="modal-actions">
            <button
              type="button"
              className="secondary-button"
              onClick={onClose}
            >
              Hủy
            </button>
            <button type="submit" className="primary-button" disabled={pending}>
              {pending ? "Đang lưu…" : "Lưu"}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
