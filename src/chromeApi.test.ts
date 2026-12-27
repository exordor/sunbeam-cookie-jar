import { afterEach, describe, expect, it, vi } from "vitest";
import { getActivePage, replaceCookie } from "./chromeApi";
import type { SerializableCookie } from "./types";

const cookie: SerializableCookie = {
  name: "old",
  value: "1",
  domain: "example.com",
  hostOnly: true,
  path: "/",
  secure: true,
  httpOnly: false,
  sameSite: "lax",
  session: true,
  storeId: "0"
};

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("replaceCookie", () => {
  it("restores the old cookie when writing the new one fails", async () => {
    const written: string[] = [];
    const runtime: { lastError?: { message: string } } = {};
    vi.stubGlobal("chrome", {
      runtime,
      cookies: {
        remove: (_details: unknown, done: () => void) => done(),
        set: (details: { name: string }, done: () => void) => {
          if (details.name === "new") {
            runtime.lastError = { message: "rejected" };
          } else {
            written.push(details.name);
          }
          done();
          delete runtime.lastError;
        }
      }
    });

    await expect(replaceCookie(cookie, { ...cookie, name: "new" })).rejects.toThrow("rejected");
    expect(written).toEqual(["old"]);
  });
});

function stubTabs(currentTab: unknown) {
  vi.stubGlobal("chrome", {
    runtime: {},
    tabs: {
      getCurrent: (done: (tab: unknown) => void) => done(currentTab),
      query: (info: { active?: boolean }, done: (tabs: unknown[]) => void) =>
        done(info.active ? [{ url: "chrome://settings/" }] : [{ url: "https://other.example/" }])
    }
  });
}

describe("getActivePage", () => {
  it("does not fall back to another site when the active tab is unsupported", async () => {
    stubTabs(undefined);
    await expect(getActivePage()).rejects.toThrow("http and https");
  });

  it("uses a web tab when popup.html is itself open as a tab", async () => {
    stubTabs({ id: 1 });
    await expect(getActivePage()).resolves.toMatchObject({ origin: "https://other.example" });
  });
});
