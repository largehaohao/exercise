import { useEffect, useRef, useState } from "react";
import {
  beginWechat,
  getCapabilities,
  type Capability,
} from "../../api/wechat";
import type { CloudUser } from "../../api/auth";

export function WechatAccess({
  user,
  disabled = false,
}: {
  user: CloudUser | null;
  disabled?: boolean;
}) {
  const [cap, setCap] = useState<Capability | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const request = useRef<AbortController | null>(null);
  useEffect(() => {
    const c = new AbortController();
    getCapabilities(c.signal)
      .then((v) => setCap(v.wechat))
      .catch(() => {});
    return () => {
      c.abort();
      request.current?.abort();
    };
  }, [user?.id]);
  async function begin() {
    if (busy) return;
    setBusy(true);
    setError("");
    const c = new AbortController();
    request.current = c;
    try {
      const url = await beginWechat(user ? "bind" : "login", c.signal);
      if (!c.signal.aborted) window.location.assign(url);
    } catch (e) {
      if (!c.signal.aborted) {
        setError(e instanceof Error ? e.message : "授权失败");
        setBusy(false);
      }
    }
  }
  return (
    <section className="account-feature" aria-label="微信账号">
      <button
        type="button"
        className="secondary-btn"
        disabled={
          disabled ||
          busy ||
          !cap?.available ||
          user?.wechatLinked === true ||
          (!!user && user.id <= 0)
        }
        onClick={() => void begin()}
      >
        {user?.wechatLinked
          ? "微信已绑定"
          : busy
            ? "正在前往微信…"
            : !cap?.available
              ? "微信登录暂未开通"
              : user
                ? "绑定微信"
                : "微信登录"}
      </button>
      {cap?.mode === "mock" && (
        <p className="muted">开发模拟 · 不是真实微信登录</p>
      )}
      {!user && cap?.available && (
        <p className="muted">
          已有账号请先使用原方式登录再绑定，避免创建两个账号。
        </p>
      )}
      {error && <p role="alert">{error}</p>}
    </section>
  );
}
