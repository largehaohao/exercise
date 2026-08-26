import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { MembershipPanel } from "./MembershipPanel";
import { claimDbForUser } from "../../db/scopedDb";
import { setStoredToken } from "../../api/client";
beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  claimDbForUser(7);
  setStoredToken("user-seven");
});
afterEach(() => vi.unstubAllGlobals());
function install(sales = true) {
  let paid = false;
  const bodies: string[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      let body: unknown;
      const order = {
        id: "order-1",
        planId: "monthly",
        amount: 1000,
        currency: "CNY",
        months: 1,
        status: paid ? "paid" : "pending",
        environment: "mock",
        codeUrl: "mock://local-payment",
        createdAt: Date.now(),
        expiresAt: Date.now() + 900000,
      };
      if (url.endsWith("/membership/plans"))
        body = {
          plans: [
            {
              id: "monthly",
              name: "月会员",
              amount: 1000,
              currency: "CNY",
              months: 1,
            },
            {
              id: "yearly",
              name: "年会员",
              amount: 20000,
              currency: "CNY",
              months: 12,
            },
          ],
          payment: { mode: "mock", available: true },
          salesEnabled: sales,
        };
      else if (url.endsWith("/membership"))
        body = {
          status: paid ? "active" : "none",
          expiresAt: paid ? Date.now() + 900000 : null,
          serverNow: Date.now(),
          environment: "mock",
        };
      else if (url.endsWith("/mock-confirm")) {
        paid = true;
        body = { ...order, status: "paid" };
      } else if (url.endsWith("/orders") && init?.method === "POST") {
        bodies.push(String(init.body));
        body = order;
      } else if (url.endsWith("/orders")) body = { orders: [] };
      else body = order;
      return new Response(JSON.stringify(body));
    }),
  );
  return bodies;
}
it("shows exact prices and keeps checkout disabled before sales launch", async () => {
  install(false);
  render(<MembershipPanel userID={7} />);
  await screen.findByText("¥10");
  expect(screen.getByText("¥200")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "购买月会员" })).toBeDisabled();
  expect(screen.getByText(/在线私教.*暂未开放/)).toBeInTheDocument();
});
it("does not unlock for a pending order and re-reads membership after server confirmation", async () => {
  install();
  render(<MembershipPanel userID={7} />);
  await userEvent.click(
    await screen.findByRole("button", { name: "购买月会员" }),
  );
  await screen.findByText("等待支付确认");
  expect(screen.queryByText("会员已开通")).not.toBeInTheDocument();
  await userEvent.click(screen.getByRole("button", { name: "模拟支付成功" }));
  await screen.findByText("会员已开通");
});
it("does not let an old account response replace the current account", async () => {
  let resolve!: (r: Response) => void;
  const responses = install();
  const real = fetch;
  vi.stubGlobal(
    "fetch",
    vi.fn((url: string, init?: RequestInit) =>
      url.endsWith("/membership") && !resolve
        ? new Promise<Response>((r) => {
            resolve = r;
          })
        : real(url, init),
    ),
  );
  const view = render(<MembershipPanel userID={7} />);
  await waitFor(() => expect(resolve).toBeDefined());
  claimDbForUser(8);
  setStoredToken("eight");
  view.rerender(<MembershipPanel userID={8} />);
  await screen.findByText("普通账号");
  resolve(
    new Response(
      JSON.stringify({
        status: "active",
        expiresAt: Date.now() + 10000,
        serverNow: Date.now(),
        environment: "live",
      }),
    ),
  );
  await new Promise((r) => setTimeout(r, 10));
  expect(screen.queryByText("会员已开通")).not.toBeInTheDocument();
  expect(responses).toHaveLength(0);
});
