import { createTernSecureNextJsHandler } from "@tern-secure/nextjs/admin";
import { authHandlerOptions } from "@/lib/auth";
import { emailCode } from "@/lib/email-code";

//export const runtime = "nodejs";

const { GET, POST } = createTernSecureNextJsHandler({
  ...authHandlerOptions,
  emailCode,
});

export { GET, POST };