import { webcrypto } from "node:crypto";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { beginWechat, finishWechat } from "./wechat";
import { getStoredToken, setStoredToken } from "./client";
import { activeUserId, claimDbForUser, releaseDbForUser } from "../db/scopedDb";

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  releaseDbForUser();
  vi.stubGlobal("crypto", webcrypto);
});
afterEach(() => vi.unstubAllGlobals());
it("sends only a challenge on start and adopts the verified login account", async () => {
  let startBody: Record<string, unknown> = {};
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init: RequestInit) => {
      if (url.endsWith("/start")) {
        startBody = JSON.parse(String(init.body));
        return new Response(
          JSON.stringify({
            url: "https://open.weixin.qq.com/connect/qrconnect?state=test",
          }),
        );
      }
      return new Response(
        JSON.stringify({
          intent: "login",
          token: "new-token",
          user: { id: 12, username: "wx", createdAt: 1 },
        }),
      );
    }),
  );
  const url = await beginWechat("login");
  expect(startBody).toEqual({
    intent: "login",
    challenge: expect.stringMatching(/^[a-f0-9]{64}$/),
  });
  expect(url).not.toContain("verifier");
  expect(activeUserId()).toBeNull();
  await finishWechat("ticket", "login");
  expect(activeUserId()).toBe(12);
  expect(getStoredToken()).toBe("new-token");
});
it("requires the original account to bind and does not replace its token", async () => {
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
              : {
                  intent: "bind",
                  user: { id: 7, username: "old", createdAt: 1 },
                },
          ),
        ),
    ),
  );
  await beginWechat("bind");
  await finishWechat("ticket", "bind");
  expect(activeUserId()).toBe(7);
  expect(getStoredToken()).toBe("existing");
  await beginWechat("bind");
  claimDbForUser(8);
  await expect(finishWechat("ticket2", "bind")).rejects.toThrow("账号已变化");
});
it("does not exchange without a browser verifier", async () => {
  const fetcher = vi.fn();
  vi.stubGlobal("fetch", fetcher);
  await expect(finishWechat("ticket", "login")).rejects.toThrow("授权已失效");
  expect(fetcher).not.toHaveBeenCalled();
});
it("does not switch accounts when the session changes while exchange is in flight", async () => {
  let resolve!: (r: Response) => void;
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) =>
      url.endsWith("/start")
        ? new Response(
            JSON.stringify({
              url: "https://open.weixin.qq.com/connect/qrconnect",
            }),
          )
        : new Promise<Response>((r) => {
            resolve = r;
          }),
    ),
  );
  await beginWechat("login");
  const pending = finishWechat("ticket", "login");
  claimDbForUser(9);
  setStoredToken("other");
  resolve(
    new Response(
      JSON.stringify({
        intent: "login",
        token: "wrong",
        user: { id: 12, username: "wx", createdAt: 1 },
      }),
    ),
  );
  await expect(pending).rejects.toThrow("账号已变化");
  expect(activeUserId()).toBe(9);
  expect(getStoredToken()).toBe("other");
});
