import { useEffect, useRef, useState } from "react";
import QRCode from "qrcode";
import {
  confirmMockOrder,
  getOrder,
  price,
  refreshOrder,
  type Order,
} from "../../api/billing";
import { getStoredToken } from "../../api/client";
import { activeUserId } from "../../db/scopedDb";

export const orderLabel: Record<Order["status"], string> = {
  creating: "支付创建结果待确认",
  pending: "等待支付确认",
  paid: "支付已确认",
  closed: "订单已关闭",
  failed: "支付创建失败",
};
export function OrderCheckout({
  order,
  onPaid,
  onClose,
}: {
  order: Order;
  onPaid: () => void;
  onClose: () => void;
}) {
  const [current, setCurrent] = useState(order);
  const [expired, setExpired] = useState(order.expiresAt <= Date.now());
  const [qr, setQr] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const owner = useRef({ uid: activeUserId(), token: getStoredToken() });
  const manual = useRef<AbortController | null>(null);
  const onPaidRef = useRef(onPaid);
  onPaidRef.current = onPaid;
  const notified = useRef(false);
  const validOwner = () =>
    owner.current.uid === activeUserId() &&
    owner.current.token === getStoredToken();
  useEffect(() => () => manual.current?.abort(), []);
  useEffect(() => {
    if (current.status === "paid" && !notified.current) {
      notified.current = true;
      onPaidRef.current();
    }
  }, [current.status]);
  useEffect(() => {
    let cancelled = false;
    setQr("");
    if (
      current.environment === "live" &&
      current.status === "pending" &&
      current.codeUrl?.startsWith("weixin://wxpay/") &&
      !expired
    ) {
      QRCode.toDataURL(current.codeUrl, { width: 240, margin: 4 })
        .then((v) => {
          if (!cancelled) setQr(v);
        })
        .catch(() => {
          if (!cancelled) setError("二维码生成失败，请重新打开订单");
        });
    }
    return () => {
      cancelled = true;
    };
  }, [current.codeUrl, current.environment, current.status, expired]);
  useEffect(() => {
    if (!["pending", "creating"].includes(current.status)) return;
    let timer: number | undefined;
    let request: AbortController | null = null;
    let stopped = false;
    function schedule() {
      if (stopped || document.hidden || !validOwner()) return;
      const remaining = current.expiresAt - Date.now();
      if (remaining <= 0) {
        setExpired(true);
        return;
      }
      timer = window.setTimeout(() => void poll(), Math.min(3000, remaining));
    }
    async function poll() {
      if (stopped || document.hidden || !validOwner()) return;
      if (current.expiresAt <= Date.now()) {
        setExpired(true);
        return;
      }
      request = new AbortController();
      try {
        const next = await getOrder(current.id, request.signal);
        if (!stopped && !request.signal.aborted && validOwner()) {
          setCurrent(next);
          if (!["creating", "pending"].includes(next.status)) return;
        }
      } catch (e) {
        if (!request.signal.aborted && !stopped)
          setError(e instanceof Error ? e.message : "暂无法确认支付结果");
      }
      schedule();
    }
    function visibility() {
      window.clearTimeout(timer);
      request?.abort();
      if (!document.hidden) schedule();
    }
    document.addEventListener("visibilitychange", visibility);
    schedule();
    return () => {
      stopped = true;
      window.clearTimeout(timer);
      request?.abort();
      document.removeEventListener("visibilitychange", visibility);
    };
  }, [current.id, current.status, current.expiresAt]);
  async function refresh(mock = false) {
    if (busy || !validOwner()) return;
    setBusy(true);
    setError("");
    const c = new AbortController();
    manual.current = c;
    try {
      const next = await (mock
        ? confirmMockOrder(current.id, c.signal)
        : refreshOrder(current.id, c.signal));
      if (!c.signal.aborted && validOwner()) setCurrent(next);
    } catch (e) {
      if (!c.signal.aborted)
        setError(e instanceof Error ? e.message : "结果待确认，请稍后查询");
    } finally {
      if (!c.signal.aborted) setBusy(false);
    }
  }
  return (
    <section className="membership-checkout" aria-label="会员订单">
      <h4>
        {current.months === 12 ? "年会员" : "月会员"} · {price(current.amount)}
      </h4>
      <p role="status">{orderLabel[current.status]}</p>
      <small className="muted membership-order-id">订单号 {current.id}</small>
      {current.environment === "mock" && (
        <p className="membership-mock">开发模拟 · 不会扣款，不是真实微信支付</p>
      )}
      {qr && !expired && (
        <>
          <img src={qr} width={240} height={240} alt="微信支付二维码" />
          <p>请用另一台设备上的微信扫码支付。</p>
        </>
      )}
      {expired && current.status !== "paid" && (
        <p>二维码已过期；如已付款，请刷新支付结果核对，勿重复付款。</p>
      )}
      {current.status !== "paid" && (
        <div className="membership-actions">
          <button type="button" disabled={busy} onClick={() => void refresh()}>
            刷新支付结果
          </button>
          {current.environment === "mock" &&
            current.status === "pending" &&
            !expired && (
              <button
                type="button"
                disabled={busy}
                onClick={() => void refresh(true)}
              >
                模拟支付成功
              </button>
            )}
        </div>
      )}
      {error && <p role="alert">{error}</p>}
      <button type="button" className="secondary-btn" onClick={onClose}>
        返回会员中心
      </button>
    </section>
  );
}
