"use client";

import { useState } from "react";
import { useAuth } from "@tern-secure/nextjs";
import { Button } from "@/components/ui/button";

export function SignOutButton() {
  const { signOut } = useAuth();
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);

  const handleSignOut = async () => {
    setPending(true);
    setFailed(false);
    try {
      await signOut({
        async onBeforeSignOut() {
          const response = await fetch("/api/auth/sign-out", { method: "POST" });
          if (!response.ok) throw new Error(`Sign out failed (${response.status})`);
        },
      });
    } catch (error) {
      console.error(error);
      setFailed(true);
      setPending(false);
    }
  };

  return (
    <>
      <Button variant="outline" onClick={handleSignOut} disabled={pending}>
        {pending ? "Signing out…" : "Sign out"}
      </Button>
      <p role="status" className="text-destructive">
        {failed ? "Could not sign you out. Try again." : null}
      </p>
    </>
  );
}
