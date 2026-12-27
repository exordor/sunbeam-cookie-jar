import { describe, expect, it } from "vitest";
import { cookieIdentityKey } from "./cookieIdentity";

describe("cookie identity", () => {
  it("separates a host-only cookie from a domain cookie of the same name", () => {
    const base = { name: "id", path: "/", storeId: "0" };
    expect(cookieIdentityKey({ ...base, domain: "example.com", hostOnly: true })).not.toBe(
      cookieIdentityKey({ ...base, domain: ".example.com", hostOnly: false })
    );
  });
});
