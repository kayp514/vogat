import type { ReactNode } from "react";
import { Input } from "@/components/ui/input";
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
  FieldTitle,
} from "@/components/ui/field";
import { Building2, Globe, Mail, type LucideIcon } from "lucide-react";
import type { CurrentUser, OnboardingData } from "@/components/onboard";
import { ROOT_DOMAIN } from "@/lib/hosts";
import { MAX_NAME_LENGTH, labelProblem, nameProblem } from "@/lib/org-label";
import { MIN_PASSWORD_LENGTH, passwordProblem } from "@/lib/password";

interface OnboardStepProps {
  step: number;
  data: OnboardingData;
  /** Web label made from the account name. */
  domain: string;
  currentUser: CurrentUser;
  /** True after the user tried to continue with a missing or wrong value. */
  showErrors: boolean;
  onUpdate: (updates: Partial<OnboardingData>) => void;
}

export function OnboardStep({
  step,
  data,
  domain,
  currentUser,
  showErrors,
  onUpdate,
}: OnboardStepProps) {
  if (step === 1) {
    const problem = showErrors ? nameProblem(data.accountName) : null;
    return (
      <FieldGroup>
        <Field data-invalid={problem ? true : undefined}>
          <FieldLabel htmlFor="accountName">Company / Team Name</FieldLabel>
          <Input
            id="accountName"
            name="organization"
            autoComplete="organization"
            placeholder="Acme Inc. or My Team…"
            value={data.accountName}
            onChange={(e) => onUpdate({ accountName: e.target.value })}
            maxLength={MAX_NAME_LENGTH}
            aria-invalid={problem ? true : undefined}
            aria-describedby={
              problem ? "accountName-error" : "accountName-hint"
            }
            autoFocus
          />
          {problem ? (
            <FieldError id="accountName-error" className="text-xs">
              {problem}
            </FieldError>
          ) : (
            <FieldDescription id="accountName-hint" className="text-xs">
              Enter your company name, or a team name if you&apos;re trying out
              our PBX.
            </FieldDescription>
          )}
        </Field>
      </FieldGroup>
    );
  }

  if (step === 2) {
    const problem = labelProblem(domain);
    return (
      <div className="flex flex-col gap-4">
        <p className="text-sm text-muted-foreground">
          We made your web address from your name.
        </p>

        <Field>
          <FieldTitle>Web address</FieldTitle>
          <div className="flex items-center gap-2 p-3 rounded-lg bg-muted border">
            <Globe
              className="size-4 text-muted-foreground shrink-0"
              aria-hidden="true"
            />
            <span
              translate="no"
              className="min-w-0 break-all font-mono text-sm font-medium"
            >
              {domain || "your-name"}.{ROOT_DOMAIN}
            </span>
          </div>
          {problem ? (
            <FieldError className="text-xs">
              {problem} Go back and change the name.
            </FieldError>
          ) : (
            <FieldDescription className="text-xs">
              You&apos;ll sign in to your PBX at this address.
            </FieldDescription>
          )}
        </Field>
      </div>
    );
  }

  if (step === 3) {
    return (
      <div className="flex flex-col gap-4">
        <p className="text-sm text-muted-foreground">
          Check your account details. You choose a password in the next step.
        </p>

        <dl className="rounded-lg border divide-y">
          <Detail icon={Building2} label="Name">
            {data.accountName.trim()}
          </Detail>
          <Detail icon={Globe} label="Web address">
            <span translate="no" className="break-all font-mono text-sm">
              {domain}.{ROOT_DOMAIN}
            </span>
          </Detail>
          <Detail icon={Mail} label="Email">
            {currentUser.email}
          </Detail>
        </dl>
      </div>
    );
  }

  if (step === 4) {
    const problem = showErrors ? passwordProblem(data.password) : null;
    const mismatch =
      showErrors && !problem && data.confirmPassword !== data.password;
    return (
      <FieldGroup>
        {/* Tells password managers which account the password is for. */}
        <input
          type="email"
          name="email"
          autoComplete="username"
          value={currentUser.email}
          readOnly
          hidden
        />
        <Field data-invalid={problem ? true : undefined}>
          <FieldLabel htmlFor="password">Password</FieldLabel>
          <Input
            id="password"
            name="password"
            type="password"
            autoComplete="new-password"
            value={data.password}
            onChange={(e) => onUpdate({ password: e.target.value })}
            aria-invalid={problem ? true : undefined}
            aria-describedby={problem ? "password-error" : "password-hint"}
            autoFocus
          />
          {problem ? (
            <FieldError id="password-error" className="text-xs">
              {problem}
            </FieldError>
          ) : (
            <FieldDescription id="password-hint" className="text-xs">
              At least {MIN_PASSWORD_LENGTH} characters. You&apos;ll use it to
              sign in to your organization.
            </FieldDescription>
          )}
        </Field>
        <Field data-invalid={mismatch || undefined}>
          <FieldLabel htmlFor="confirmPassword">Confirm password</FieldLabel>
          <Input
            id="confirmPassword"
            name="confirmPassword"
            type="password"
            autoComplete="new-password"
            value={data.confirmPassword}
            onChange={(e) => onUpdate({ confirmPassword: e.target.value })}
            aria-invalid={mismatch || undefined}
            aria-describedby={mismatch ? "confirmPassword-error" : undefined}
          />
          {mismatch ? (
            <FieldError id="confirmPassword-error" className="text-xs">
              The passwords do not match. Enter the same password again.
            </FieldError>
          ) : null}
        </Field>
      </FieldGroup>
    );
  }

  return null;
}

function Detail({
  icon: Icon,
  label,
  children,
}: {
  icon: LucideIcon;
  label: string;
  children: ReactNode;
}) {
  return (
    <div className="flex justify-between items-center gap-4 p-4">
      <dt className="flex shrink-0 items-center gap-3 text-sm text-muted-foreground">
        <Icon className="size-4" aria-hidden="true" />
        {label}
      </dt>
      <dd className="min-w-0 text-right font-medium wrap-anywhere">
        {children}
      </dd>
    </div>
  );
}
