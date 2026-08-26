import { apiFetch } from "./client";
import type { Capability } from "./wechat";
export type Plan = {
  id: string;
  name: string;
  amount: number;
  currency: string;
  months: number;
};
export type Membership = {
  status: "none" | "active" | "expired";
  expiresAt: number | null;
  serverNow: number;
  environment: "mock" | "live";
};
export type Order = {
  id: string;
  planId: string;
  amount: number;
  currency: string;
  months: number;
  status: "creating" | "pending" | "paid" | "closed" | "failed";
  environment: "mock" | "live";
  codeUrl?: string;
  createdAt: number;
  expiresAt: number;
};
export type PlansResponse = {
  plans: Plan[];
  payment: Capability;
  salesEnabled: boolean;
};
export const getMembership = (signal?: AbortSignal) =>
  apiFetch<Membership>("/api/v1/membership", { signal });
export const getPlans = (signal?: AbortSignal) =>
  apiFetch<PlansResponse>("/api/v1/membership/plans", { signal, token: null });
export const createOrder = (
  planId: string,
  key: string,
  signal?: AbortSignal,
) =>
  apiFetch<Order>("/api/v1/billing/orders", {
    method: "POST",
    body: JSON.stringify({ planId, idempotencyKey: key }),
    signal,
  });
export const getOrder = (id: string, signal?: AbortSignal) =>
  apiFetch<Order>(`/api/v1/billing/orders/${encodeURIComponent(id)}`, {
    signal,
  });
export const listOrders = (before?: string, signal?: AbortSignal) =>
  apiFetch<{ orders: Order[] }>(
    `/api/v1/billing/orders${before ? "?before=" + encodeURIComponent(before) : ""}`,
    { signal },
  );
export const refreshOrder = (id: string, signal?: AbortSignal) =>
  apiFetch<Order>(`/api/v1/billing/orders/${encodeURIComponent(id)}/refresh`, {
    method: "POST",
    signal,
  });
export const confirmMockOrder = (id: string, signal?: AbortSignal) =>
  apiFetch<Order>(
    `/api/v1/billing/orders/${encodeURIComponent(id)}/mock-confirm`,
    { method: "POST", body: "{}", signal },
  );
export const price = (amount: number) =>
  `¥${(amount / 100).toLocaleString("zh-CN", { maximumFractionDigits: 2 })}`;
