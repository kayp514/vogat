import { afterEach, describe, expect, it, vi } from "vitest";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

async function loadHosts(rootDomain: string, authPort: string) {
  vi.stubEnv("NEXT_PUBLIC_ROOT_DOMAIN", rootDomain);
  vi.stubEnv("NEXT_PUBLIC_AUTH_PORT", authPort);
  return import("@/lib/hosts");
}

describe("AUTH_API_URL", () => {
  it("is the bare host in production, where the SDK adds https://", async () => {
    const hosts = await loadHosts("app.ternsecure.com", "");
    expect(hosts.AUTH_API_URL).toBe("auth.app.ternsecure.com");
    expect(hosts.AUTH_ORIGIN).toBe("https://auth.app.ternsecure.com");
  });

  it("is the full origin in development, where the SDK uses it as is", async () => {
    const hosts = await loadHosts("app.localhost", "5001");
    expect(hosts.AUTH_API_URL).toBe("https://auth.app.localhost:5001");
  });
});
