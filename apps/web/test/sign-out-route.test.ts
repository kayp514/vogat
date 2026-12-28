import { beforeEach, describe, expect, it, vi } from "vitest";

const { clearNextSessionCookie } = vi.hoisted(() => ({ clearNextSessionCookie: vi.fn() }));
vi.mock("@tern-secure/nextjs/admin", () => ({ clearNextSessionCookie }));

import { POST } from "@/app/api/auth/sign-out/route";

const post = (origin?: string) =>
  POST(
    new Request("https://acme.app.example/api/auth/sign-out", {
      method: "POST",
      headers: { host: "acme.app.example", ...(origin && { origin }) },
    }),
  );

beforeEach(() => {
  vi.resetAllMocks();
  clearNextSessionCookie.mockResolvedValue({ success: true, message: "" });
});

describe("POST /api/auth/sign-out", () => {
  it("clears the session on the shared cookie domain", async () => {
    expect((await post("https://acme.app.example")).status).toBe(200);
    expect(clearNextSessionCookie.mock.calls[0][0].cookies.domain).toMatch(/^\./);
  });

  it.each([undefined, "null", "https://evil.example"])("refuses the origin %s", async (origin) => {
    expect((await post(origin)).status).toBe(403);
    expect(clearNextSessionCookie).not.toHaveBeenCalled();
  });

  it("reports a failure", async () => {
    clearNextSessionCookie.mockResolvedValue({ success: false, message: "" });
    expect((await post("https://acme.app.example")).status).toBe(500);
  });
});
