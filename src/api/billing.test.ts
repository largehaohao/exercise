import { expect, it, vi, afterEach } from "vitest";
import { createOrder, listOrders } from "./billing";
afterEach(() => vi.unstubAllGlobals());
it("sends only the plan and purchase key, never client pricing or user id", async () => {
  let body: unknown;
  vi.stubGlobal(
    "fetch",
    vi.fn(async (_url: string, init: RequestInit) => {
      body = JSON.parse(String(init.body));
      return new Response(
        JSON.stringify({ id: "order", amount: 1000, status: "pending" }),
      );
    }),
  );
  const order = await createOrder("monthly", "intent-1");
  expect(body).toEqual({ planId: "monthly", idempotencyKey: "intent-1" });
  expect(order.amount).toBe(1000);
});
it("encodes the pagination cursor instead of allowing extra query parameters", async () => {
  let target = "";
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => {
      target = url;
      return new Response('{"orders":[]}');
    }),
  );
  await listOrders("one&userId=2");
  expect(target).toContain("before=one%26userId%3D2");
});
