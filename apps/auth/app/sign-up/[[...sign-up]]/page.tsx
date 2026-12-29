import { SignUp } from "@tern-secure/nextjs";
import { ONBOARDING_URL } from "@/lib/hosts";

export const instant = false

export default function SignUpPage() {
  return (
    <SignUp
      appearance={{ theme: "auto", layout: { socialButtonsPlacement: "top" } }}
      routing="path"
      path="/sign-up"
      // The password is chosen once, at the end of onboarding (VGT-172).
      strategy="email_code"
      // Used without a `redirect_url`. SignUp ignores `fallbackRedirectUrl` today and
      // reads the sign-in value, so both are set.
      signInFallbackRedirectUrl={ONBOARDING_URL}
      fallbackRedirectUrl={ONBOARDING_URL}
      socialProviders={[{ name: "google", options: { mode: "popup" } }]}
    />
  );
}
