import { useState } from "react";
import { GoogleLogin } from "@react-oauth/google";

interface LoginPageProps {
  googleConfigured: boolean;
  isSubmitting: boolean;
  error?: string;
  onCredential: (credential: string) => void;
}

export default function LoginPage({
  googleConfigured,
  isSubmitting,
  error,
  onCredential,
}: LoginPageProps) {
  const [googleError, setGoogleError] = useState<string>();

  return (
    <div className="login-shell">
      <a className="skip-link" href="#login-title">
        Đi tới đăng nhập
      </a>
      <header className="login-header">
        <div className="brand-lockup">
          <span className="brand-mark" aria-hidden="true">
            W
          </span>
          <span className="wordmark" translate="no">
            Wishora
          </span>
        </div>
        <span className="header-note">SỔ SINH NHẬT CÁ NHÂN</span>
      </header>
      <main className="login-main">
        <section className="login-card" aria-labelledby="login-title">
          <div className="login-card-topline">
            <span className="eyebrow">CHÀO MỪNG BẠN</span>
            <span className="card-index" aria-hidden="true">
              01 / 01
            </span>
          </div>
          <h1 id="login-title" tabIndex={-1}>
            Ngày vui luôn đáng nhớ.
          </h1>
          <p className="login-description">
            Đăng nhập để tiếp tục vào <span translate="no">Wishora</span>.
          </p>
          {googleConfigured ? (
            <div className={`google-button${isSubmitting ? " is-busy" : ""}`}>
              {isSubmitting ? (
                <span
                  className="loader"
                  role="status"
                  aria-label="Đang xác minh…"
                />
              ) : (
                <GoogleLogin
                  locale="vi"
                  onSuccess={(response) => {
                    if (response.credential) {
                      setGoogleError(undefined);
                      onCredential(response.credential);
                    } else {
                      setGoogleError(
                        "Google không trả về thông tin đăng nhập hợp lệ.",
                      );
                    }
                  }}
                  onError={() =>
                    setGoogleError(
                      "Không thể mở đăng nhập Google. Vui lòng thử lại.",
                    )
                  }
                  useOneTap={false}
                  text="signin_with"
                  shape="rectangular"
                  size="large"
                />
              )}
            </div>
          ) : (
            <div className="config-notice">
              Chưa cấu hình Google Client ID. Thêm{" "}
              <code translate="no">VITE_GOOGLE_CLIENT_ID</code> vào tệp môi
              trường để bật đăng nhập.
            </div>
          )}
          {(error || googleError) && (
            <p className="login-error" role="alert" aria-live="polite">
              {error || googleError}
            </p>
          )}
          <p className="access-note">
            Chỉ email được cấp quyền mới có thể truy cập.
          </p>
        </section>
      </main>
      <footer className="login-footer">
        <span>RIÊNG TƯ THEO THIẾT KẾ</span>
        <span>
          <span translate="no">WISHORA</span> · VIỆT NAM
        </span>
      </footer>
    </div>
  );
}
