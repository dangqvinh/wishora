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
    <main className="login-shell">
      <div className="login-side">
        <div className="brand-lockup">
          <span className="brand-mark" aria-hidden="true">
            W
          </span>
          <span className="wordmark">Wishora</span>
        </div>
        <section className="login-copy">
          <span className="eyebrow">NHỮNG NGÀY ĐÁNG NHỚ</span>
          <h1>Giữ những ngày vui ở thật gần.</h1>
          <p>
            Một góc riêng để bạn nhớ ngày sinh nhật của những người mình thương.
          </p>
        </section>
        <div className="login-footer">
          <span>RIÊNG TƯ THEO THIẾT KẾ</span>
          <span>01 / 01</span>
        </div>
      </div>
      <section className="login-panel" aria-labelledby="login-title">
        <div className="login-panel-inner">
          <span className="eyebrow">CHÀO MỪNG BẠN</span>
          <h2 id="login-title">Đăng nhập</h2>
          <p className="login-description">
            Tiếp tục vào không gian Wishora của bạn.
          </p>
          {googleConfigured ? (
            <div className={`google-button${isSubmitting ? " is-busy" : ""}`}>
              {isSubmitting ? (
                <span className="loader" aria-label="Đang xác minh" />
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
              Chưa cấu hình Google Client ID. Thêm `VITE_GOOGLE_CLIENT_ID` vào
              tệp môi trường để bật đăng nhập.
            </div>
          )}
          {(error || googleError) && (
            <p className="login-error" role="alert">
              {error || googleError}
            </p>
          )}
          <p className="access-note">
            Chỉ email được quản trị viên cho phép mới có thể truy cập.
          </p>
        </div>
        <div className="panel-bottom">
          <span>WISHORA</span>
          <span>AN TOÀN · RIÊNG TƯ</span>
        </div>
      </section>
    </main>
  );
}
