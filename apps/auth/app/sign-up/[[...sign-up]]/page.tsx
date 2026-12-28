import { SignUp } from "@tern-secure/nextjs";

export default function SignUpPage() {
  return (
    <SignUp
      appearance={{ theme: "auto", layout: { socialButtonsPlacement: "top" } }}
      socialProviders={[{ name: "google", options: { mode: "popup" } }]}
    />
  );
}
