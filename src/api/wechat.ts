import { acceptAuthResponse, type AuthResponse, type CloudUser } from "./auth";
import { apiBaseUrl, apiFetch, getStoredToken } from "./client";
import { activeUserId } from "../db/scopedDb";

export type Capability = {
  mode: "disabled" | "mock" | "live";
  available: boolean;
  reason?: string;
};
export type Capabilities = {
  wechat: Capability;
  payment: Capability;
  salesEnabled: boolean;
};
export type WechatResult =
  | (AuthResponse & { intent: "login" })
  | { user: CloudUser; intent: "bind" };
type Flow = {
  verifier: string;
  intent: "login" | "bind";
  userID: number | null;
  expiresAt: number;
};
const flowKey = "daily-training-wechat-flow";
export function getCapabilities(signal?: AbortSignal): Promise<Capabilities> {
  return apiFetch("/api/v1/capabilities", { signal, token: null });
}
export function clearWechatFlow() {
  sessionStorage.removeItem(flowKey);
}
export function currentWechatFlow(): Flow {
  let flow: Flow | null = null;
  try {
    flow = JSON.parse(sessionStorage.getItem(flowKey) ?? "null") as Flow | null;
  } catch {
    /* Invalid storage is treated as expired. */
  }
  if (
    !flow ||
    !/^[a-f0-9]{64}$/.test(flow.verifier) ||
    !["login", "bind"].includes(flow.intent) ||
    !Number.isFinite(flow.expiresAt) ||
    flow.expiresAt <= Date.now()
  ) {
    clearWechatFlow();
    throw new Error("授权已失效，请重新发起微信登录");
  }
  if (flow.userID !== activeUserId()) {
    clearWechatFlow();
    throw new Error("账号已变化，请重新发起授权");
  }
  return flow;
}
export async function beginWechat(
  intent: "login" | "bind",
  signal?: AbortSignal,
): Promise<string> {
  const userID = activeUserId();
  if (
    (intent === "bind" && (userID === null || !getStoredToken())) ||
    (intent === "login" && (userID !== null || getStoredToken()))
  )
    throw new Error("请先确认当前登录账号");
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  const verifier = Array.from(bytes, (b) =>
    b.toString(16).padStart(2, "0"),
  ).join("");
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(verifier),
  );
  const challenge = Array.from(new Uint8Array(digest), (b) =>
    b.toString(16).padStart(2, "0"),
  ).join("");
  const flow: Flow = {
    verifier,
    intent,
    userID,
    expiresAt: Date.now() + 5 * 60_000,
  };
  sessionStorage.setItem(flowKey, JSON.stringify(flow));
  try {
    const { url } = await apiFetch<{ url: string }>(
      "/api/v1/auth/wechat/start",
      {
        method: "POST",
        body: JSON.stringify({ intent, challenge }),
        signal,
        ...(intent === "login" ? { token: null } : {}),
      },
    );
    if (signal?.aborted || activeUserId() !== userID)
      throw new Error("账号已变化，请重新发起授权");
    const target = new URL(url, apiBaseUrl() || window.location.origin);
    const apiOrigin = new URL(apiBaseUrl() || window.location.origin).origin;
    if (
      !(
        target.origin === "https://open.weixin.qq.com" &&
        target.pathname === "/connect/qrconnect"
      ) &&
      !(
        target.origin === apiOrigin &&
        target.pathname === "/api/v1/auth/wechat/mock"
      )
    )
      throw new Error("授权地址无效");
    return target.href;
  } catch (err) {
    clearWechatFlow();
    throw err;
  }
}
export async function previewWechat(
  ticket: string,
  signal?: AbortSignal,
): Promise<{ nickname: string; avatarUrl?: string }> {
  const flow = currentWechatFlow();
  if (flow.intent !== "bind") throw new Error("授权意图不匹配");
  return apiFetch("/api/v1/auth/wechat/preview", {
    method: "POST",
    body: JSON.stringify({ ticket, verifier: flow.verifier, intent: "bind" }),
    signal,
  });
}
export async function finishWechat(
  ticket: string,
  intent: "login" | "bind",
  signal?: AbortSignal,
): Promise<WechatResult> {
  const flow = currentWechatFlow();
  const originalToken = getStoredToken();
  if (flow.intent !== intent) throw new Error("授权意图不匹配");
  try {
    const result = await apiFetch<WechatResult>(
      "/api/v1/auth/wechat/exchange",
      {
        method: "POST",
        body: JSON.stringify({
          ticket,
          verifier: flow.verifier,
          intent,
          confirm: intent === "bind",
        }),
        signal,
        ...(intent === "login" ? { token: null } : {}),
      },
    );
    if (
      signal?.aborted ||
      activeUserId() !== flow.userID ||
      getStoredToken() !== originalToken
    )
      throw new Error("账号已变化，请重新发起授权");
    if (
      result.intent !== intent ||
      !Number.isSafeInteger(result.user?.id) ||
      result.user.id <= 0
    )
      throw new Error("授权结果无效");
    if (result.intent === "bind" && result.user.id !== flow.userID)
      throw new Error("绑定账号不匹配");
    if (result.intent === "login") {
      if (!result.token) throw new Error("授权结果无效");
      acceptAuthResponse(result);
    }
    return result;
  } finally {
    clearWechatFlow();
  }
}
