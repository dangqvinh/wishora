import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Navigate, Route, Routes, useNavigate } from "react-router-dom";
import { getCurrentUser, loginWithGoogle, logout } from "../api/auth";
import type { AuthUser } from "@wishora/shared";
import LoginPage from "./LoginPage";

const authKey = ["auth", "me"];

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
  );
}

function HomePage({
  user,
  onLogout,
}: {
  user: AuthUser;
  onLogout: () => void;
}) {
  return (
    <>
      <a className="skip-link" href="#home-content">
        Đi tới nội dung
      </a>
      <main className="home-screen" id="home-content">
        <div className="home-topline">
          <span className="wordmark" translate="no">
            Wishora
          </span>
          <button className="text-button" onClick={onLogout}>
            Đăng xuất
          </button>
        </div>
        <section className="home-welcome">
          <span className="eyebrow">KHÔNG GIAN CỦA BẠN</span>
          <h1>Xin chào{user.name ? `, ${user.name}` : ""}.</h1>
          <p className="user-email">
            Đăng nhập thành công với <span translate="no">{user.email}</span>.
          </p>
          <div className="next-step">
            <span className="next-step-mark" aria-hidden="true">
              W
            </span>
            <span>Danh sách sinh nhật sẽ xuất hiện ở đây.</span>
          </div>
        </section>
      </main>
    </>
  );
}
