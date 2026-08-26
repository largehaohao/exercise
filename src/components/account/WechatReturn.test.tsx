import { webcrypto } from "node:crypto";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, it, vi } from "vitest";
import { beginWechat } from "../../api/wechat";
import { setStoredToken, getStoredToken } from "../../api/client";
import { claimDbForUser, activeUserId } from "../../db/scopedDb";
import { WechatReturn } from "./WechatReturn";

afterEach(() => {
  vi.unstubAllGlobals();
  localStorage.clear();
  sessionStorage.clear();
});
it("previews and explicitly confirms binding without switching accounts", async () => {
  vi.stubGlobal("crypto", webcrypto);
  claimDbForUser(7);
  setStoredToken("existing");
  vi.stubGlobal(
    "fetch",
    vi.fn(
      async (url: string) =>
        new Response(
          JSON.stringify(
            url.endsWith("/start")
              ? { url: "/api/v1/auth/wechat/mock?state=test" }
              : url.endsWith("/preview")
                ? { nickname: "待绑定微信" }
                : {
                    intent: "bind",
                    user: { id: 7, username: "old", createdAt: 1 },
                  },
          ),
        ),
    ),
  );
  await beginWechat("bind");
  render(
    <WechatReturn ticket="ticket" onComplete={() => {}} onCancel={() => {}} />,
  );
  await screen.findByText("待绑定微信");
  expect(screen.queryByText("微信绑定成功")).not.toBeInTheDocument();
  await userEvent.click(
    screen.getByRole("button", { name: "确认绑定当前账号" }),
  );
  await screen.findByText("微信绑定成功");
  expect(activeUserId()).toBe(7);
  expect(getStoredToken()).toBe("existing");
});
