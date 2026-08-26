import { act, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { OrderCheckout } from "./OrderCheckout";
const order = {
  id: "order",
  planId: "monthly",
  amount: 1000,
  currency: "CNY",
  months: 1,
  status: "pending" as const,
  environment: "mock" as const,
  codeUrl: "mock://local-payment",
  createdAt: Date.now(),
  expiresAt: Date.now() + 900000,
};
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});
it("stops polling after unmount and never treats a displayed code as success", async () => {
  vi.useFakeTimers();
  const paid = vi.fn();
  let calls = 0;
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => {
      calls++;
      return new Response(JSON.stringify(order));
    }),
  );
  const view = render(
    <OrderCheckout order={order} onPaid={paid} onClose={() => {}} />,
  );
  expect(screen.getByText("等待支付确认")).toBeInTheDocument();
  expect(paid).not.toHaveBeenCalled();
  await act(async () => {
    await vi.advanceTimersByTimeAsync(3000);
  });
  expect(calls).toBe(1);
  view.unmount();
  await act(async () => {
    await vi.advanceTimersByTimeAsync(15000);
  });
  expect(calls).toBe(1);
});
