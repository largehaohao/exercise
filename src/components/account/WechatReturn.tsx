import { useEffect, useRef, useState } from "react";
import {
  clearWechatFlow,
  currentWechatFlow,
  finishWechat,
  previewWechat,
  type WechatResult,
} from "../../api/wechat";

export function WechatReturn({
  ticket,
  onComplete,
  onCancel,
}: {
  ticket: string;
  onComplete: (result: WechatResult) => void;
  onCancel: () => void;
}) {
  const [flow] = useState(() => {
    try {
      return currentWechatFlow();
    } catch {
      return null;
    }
  });
  const [nickname, setNickname] = useState("");
  const [error, setError] = useState(
    flow ? "" : "授权已失效，请重新发起微信登录",
  );
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const locked = useRef(false);
  const request = useRef<AbortController | null>(null);
  useEffect(() => {
    const c = new AbortController();
    if (flow?.intent === "bind")
      previewWechat(ticket, c.signal)
        .then((v) => {
          if (!c.signal.aborted) setNickname(v.nickname || "微信用户");
        })
        .catch((e) => {
          if (!c.signal.aborted)
            setError(e instanceof Error ? e.message : "无法读取微信身份");
        });
    return () => {
      c.abort();
      request.current?.abort();
    };
  }, [ticket, flow]);
  async function complete() {
    if (!flow || locked.current) return;
    locked.current = true;
    setBusy(true);
    setError("");
    const c = new AbortController();
    request.current = c;
    try {
      const result = await finishWechat(ticket, flow.intent, c.signal);
      if (!c.signal.aborted) {
        setDone(true);
        onComplete(result);
      }
    } catch (e) {
      if (!c.signal.aborted)
        setError(e instanceof Error ? e.message : "授权失败");
    } finally {
      if (!c.signal.aborted) setBusy(false);
    }
  }
  return (
    <section className="account-feature" aria-label="微信授权确认">
      <h3>{flow?.intent === "bind" ? "确认绑定微信" : "完成微信登录"}</h3>
      {nickname && <p>{nickname}</p>}
      {done ? (
        <p role="status">
          {flow?.intent === "bind" ? "微信绑定成功" : "微信登录成功"}
        </p>
      ) : (
        <>
          <p className="muted">
            授权凭证仅短时有效。绑定不会合并或转移训练数据。
          </p>
          <button
            type="button"
            disabled={
              busy || !flow || !!error || (flow.intent === "bind" && !nickname)
            }
            onClick={() => void complete()}
          >
            {busy
              ? "处理中…"
              : flow?.intent === "bind"
                ? "确认绑定当前账号"
                : "确认微信登录"}
          </button>
        </>
      )}
      {error && <p role="alert">{error}</p>}
      <button
        type="button"
        className="secondary-btn"
        onClick={() => {
          request.current?.abort();
          clearWechatFlow();
          onCancel();
        }}
      >
        {done ? "完成" : "取消并返回"}
      </button>
    </section>
  );
}
