import { webcrypto } from "node:crypto";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, it, vi } from "vitest";
import { AccountPanel } from "./AccountPanel";
import { beginWechat } from "../api/wechat";
import { activeUserId, releaseDbForUser } from "../db/scopedDb";
afterEach(() => {
  vi.unstubAllGlobals();
  localStorage.clear();
  sessionStorage.clear();
});
it("finishes WeChat login through the existing account database and sync flow", async () => {
  localStorage.clear();
  sessionStorage.clear();
  releaseDbForUser();
  vi.stubGlobal("crypto", webcrypto);
  const account = { id: 83, username: "wechat-user", createdAt: 1 };
  vi.stubGlobal(
    "fetch",
    vi.fn(
      async (url: string) =>
        new Response(
          JSON.stringify(
            url.endsWith("/start")
              ? { url: "https://open.weixin.qq.com/connect/qrconnect" }
              : url.endsWith("/exchange")
                ? { intent: "login", token: "wechat-token", user: account }
                : url.endsWith("/me")
                  ? { user: account }
                  : { updatedAt: 0, data: null },
          ),
        ),
    ),
  );
  await beginWechat("login");
  const close = vi.fn();
  render(
    <AccountPanel
      open
      onClose={close}
      wechatTicket="ticket"
      onWechatConsumed={() => {}}
    />,
  );
  await userEvent.click(
    await screen.findByRole("button", { name: "确认微信登录" }),
  );
  await waitFor(() => expect(activeUserId()).toBe(83));
  await waitFor(() => expect(close).toHaveBeenCalled());
});
