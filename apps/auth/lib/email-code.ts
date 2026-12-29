import type { EmailCodeOptions } from "@tern-secure/nextjs/admin";
import { Redis } from "@upstash/redis";

// One-time codes for sign-up (VGT-172). The SDK creates and checks the codes.
// This file stores them in Upstash and sends them with Resend.

const FROM = "Vogat <no-reply@mail.ternsecure.com>";

/** Staging and production share one database, so each keeps its own keys. */
const PREFIX = `vogat-auth:${process.env.VERCEL_ENV || "development"}:email-code:`;

function createStore(url: string, token: string): EmailCodeOptions["store"] {
  const redis = new Redis({ url, token });
  return {
    set: (key, value, ttl) => redis.set(PREFIX + key, value, { ex: ttl }),
    get: (key) => redis.get<string>(PREFIX + key),
    delete: async (key) => (await redis.del(PREFIX + key)) === 1,
    // One transaction, so a counter always expires.
    increment: async (key, ttl) => {
      const [, value] = await redis
        .multi()
        .set(PREFIX + key, 0, { ex: ttl, nx: true })
        .incr(PREFIX + key)
        .exec<[unknown, number]>();
      return value;
    },
  };
}

function createSendEmail(apiKey: string): EmailCodeOptions["sendEmail"] {
  return async ({ email, code, expiresInMinutes }) => {
    let problem: string;
    try {
      const response = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          authorization: `Bearer ${apiKey}`,
          "content-type": "application/json",
          "user-agent": "vogat-auth",
        },
        body: JSON.stringify({
          from: FROM,
          to: [email],
          subject: "Your Vogat verification code",
          text: `Your Vogat verification code is ${code}.\n\nIt expires in ${expiresInMinutes} minutes. If you did not ask for it, ignore this email.`,
          html: `<p>Your Vogat verification code is:</p><p style="font-size:28px;font-weight:bold;letter-spacing:4px">${code}</p><p>It expires in ${expiresInMinutes} minutes. If you did not ask for it, ignore this email.</p>`,
        }),
        cache: "no-store",
        signal: AbortSignal.timeout(10_000),
      });
      if (response.ok) return;
      const body = (await response.json().catch(() => null)) as { name?: string } | null;
      problem = `${response.status} ${body?.name ?? ""}`.trim();
    } catch (error) {
      problem = error instanceof Error ? error.name : "unknown error";
    }
    // Only the kind of error: Resend's message can contain the address.
    console.error(`Resend did not accept the sign-up code email: ${problem}`);
    throw new Error("The email was not accepted.");
  };
}

/** `undefined` turns codes off: sign-up with an email address is then refused. */
function createEmailCode(): EmailCodeOptions | undefined {
  const {
    KV_REST_API_URL: url,
    KV_REST_API_TOKEN: token,
    RESEND_API_KEY: resendKey,
    EMAIL_CODE_SECRET: secret,
    EMAIL_CODE_TEST_CODE: testCode,
  } = process.env;

  if (!url || !token || !resendKey || !secret) {
    const missing = Object.entries({
      KV_REST_API_URL: url,
      KV_REST_API_TOKEN: token,
      RESEND_API_KEY: resendKey,
      EMAIL_CODE_SECRET: secret,
    })
      .filter(([, value]) => !value)
      .map(([name]) => name);
    console.warn(`Sign-up codes by email are off. Not set: ${missing.join(", ")}`);
    return undefined;
  }

  return {
    flows: ["sign_up"],
    store: createStore(url, token),
    sendEmail: createSendEmail(resendKey),
    secret,
    // For addresses at example.test. The SDK ignores it in production.
    testCode: testCode || undefined,
  };
}

export const emailCode = createEmailCode();
