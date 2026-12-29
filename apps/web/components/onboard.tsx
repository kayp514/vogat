"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { flushSync } from "react-dom";
import { completeOnboarding } from "@/app/actions";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  CardFooter,
} from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { Loader2, Check, ArrowRight, ArrowLeft, Phone } from "lucide-react";
import { OnboardStep } from "@/components/onboard-step";
import { labelFromName, labelProblem, nameProblem } from "@/lib/org-label";
import { passwordProblem } from "@/lib/password";

export interface OnboardingData {
  accountName: string;
  password: string;
  confirmPassword: string;
}

export interface CurrentUser {
  email: string;
}

interface OnboardingProps {
  currentUser: CurrentUser;
}

const STEPS = [
  { id: 1, title: "Name", description: "What should we call your account?" },
  { id: 2, title: "Domain", description: "Your PBX subdomain" },
  { id: 3, title: "Confirm", description: "Review your account details" },
  {
    id: 4,
    title: "Password",
    description: "Choose the password you will sign in with",
  },
];

export function Onboarding({ currentUser }: OnboardingProps) {
  const [currentStep, setCurrentStep] = useState(1);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<OnboardingData>({
    accountName: "",
    password: "",
    confirmPassword: "",
  });
  // Errors show after the first try to continue, not while the user is typing.
  const [showErrors, setShowErrors] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);

  const isLastStep = currentStep === STEPS.length;
  const accountName = data.accountName.trim();
  const domain = labelFromName(accountName);
  // The web address cannot be edited, so there is nothing to submit on its step.
  const addressRefused = currentStep === 2 && labelProblem(domain) !== null;

  // A step change can remove the focused control. Keep keyboard and screen reader
  // users in the form.
  useEffect(() => {
    if (!formRef.current?.contains(document.activeElement)) {
      headingRef.current?.focus();
    }
  }, [currentStep]);

  const canProceed = (): boolean => {
    if (currentStep === 1) return nameProblem(accountName) === null;
    if (currentStep === 2) return !addressRefused;
    if (currentStep === 4) {
      return (
        passwordProblem(data.password) === null &&
        data.password === data.confirmPassword
      );
    }
    return true;
  };

  const goToStep = (step: number) => {
    setError(null);
    setShowErrors(false);
    setCurrentStep(step);
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (submitting) return;
    if (!canProceed()) {
      flushSync(() => setShowErrors(true));
      formRef.current
        ?.querySelector<HTMLElement>('[aria-invalid="true"]')
        ?.focus();
      return;
    }
    if (!isLastStep) {
      goToStep(currentStep + 1);
      return;
    }

    setSubmitting(true);
    setError(null);

    try {
      const result = await completeOnboarding({
        companyName: accountName,
        domain,
        password: data.password,
      });

      if (result.success) {
        // Land on the new organization's own host (VGT-19). /onboarding sends a
        // member to their organization's host with a server-side redirect built
        // from the stored portalName, so no URL is built here from user input.
        // The form stays disabled while the browser leaves the page.
        window.location.assign("/onboarding");
        return;
      }
      setError(result.error?.message || "Setup failed. Please try again.");
    } catch (err) {
      console.error("Onboarding error:", err);
      setError("Setup failed. Check your connection and try again.");
    }
    setSubmitting(false);
  };

  const updateData = (updates: Partial<OnboardingData>) => {
    setData((prev) => ({ ...prev, ...updates }));
  };

  return (
    <div className="min-h-screen flex flex-col bg-gradient-to-b from-background to-muted/20">
      <header className="sticky top-0 z-10 w-full py-6 bg-background/80 backdrop-blur-sm border-b border-border/40">
        <div className="flex items-center justify-center gap-3">
          <div className="flex items-center justify-center size-10 rounded-lg bg-primary text-primary-foreground">
            <Phone className="size-5" aria-hidden="true" />
          </div>
          <span
            translate="no"
            className="text-xl font-semibold tracking-tight"
          >
            VogatPBX
          </span>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center p-4 sm:p-6 lg:p-8">
        <div className="flex w-full max-w-lg flex-col gap-6">
          {/* Stepper */}
          <nav aria-label="Onboarding progress" className="px-2">
            <ol className="flex items-center justify-between">
              {STEPS.map((step, index) => (
                <li
                  key={step.id}
                  className="flex items-center flex-1"
                  aria-current={currentStep === step.id ? "step" : undefined}
                >
                  <div className="flex flex-col items-center flex-1">
                    <div
                      className={cn(
                        "size-10 rounded-full flex items-center justify-center text-sm font-medium border-2 transition-colors duration-200",
                        currentStep > step.id
                          ? "bg-primary border-primary text-primary-foreground"
                          : currentStep === step.id
                          ? "border-primary text-primary bg-primary/10"
                          : "border-muted-foreground/30 text-muted-foreground"
                      )}
                    >
                      {currentStep > step.id ? (
                        <>
                          <Check className="size-5" aria-hidden="true" />
                          <span className="sr-only">Completed:</span>
                        </>
                      ) : (
                        step.id
                      )}
                    </div>
                    <span
                      className={cn(
                        "mt-2 text-xs font-medium text-center transition-colors duration-200",
                        currentStep >= step.id
                          ? "text-foreground"
                          : "text-muted-foreground"
                      )}
                    >
                      {step.title}
                    </span>
                  </div>
                  {index < STEPS.length - 1 && (
                    <div
                      className={cn(
                        "h-0.5 flex-1 mx-2 -mt-6 transition-colors duration-200",
                        currentStep > step.id
                          ? "bg-primary"
                          : "bg-muted-foreground/30"
                      )}
                      aria-hidden="true"
                    />
                  )}
                </li>
              ))}
            </ol>
          </nav>

          <form ref={formRef} onSubmit={handleSubmit} noValidate>
            <Card className="shadow-lg">
              <CardHeader className="pb-4">
                <CardTitle className="text-lg">
                  <h1 ref={headingRef} tabIndex={-1} className="outline-none">
                    {STEPS[currentStep - 1].title}
                  </h1>
                </CardTitle>
                <CardDescription>
                  {STEPS[currentStep - 1].description}
                </CardDescription>
              </CardHeader>

              <CardContent className="min-h-[180px]">
                {error && (
                  <div
                    role="alert"
                    className="mb-4 p-3 rounded-md bg-destructive/10 text-destructive text-sm"
                  >
                    {error}
                  </div>
                )}

                <OnboardStep
                  step={currentStep}
                  data={data}
                  domain={domain}
                  showErrors={showErrors}
                  currentUser={currentUser}
                  onUpdate={updateData}
                />
              </CardContent>

              <CardFooter className="flex justify-between pt-2">
                {currentStep > 1 ? (
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => goToStep(currentStep - 1)}
                    disabled={submitting}
                  >
                    <ArrowLeft data-icon="inline-start" aria-hidden="true" />
                    Back
                  </Button>
                ) : (
                  <div />
                )}

                {!isLastStep ? (
                  <Button key="next" type="submit" disabled={addressRefused}>
                    Continue
                    <ArrowRight data-icon="inline-end" aria-hidden="true" />
                  </Button>
                ) : (
                  <Button
                    key="complete"
                    type="submit"
                    disabled={submitting}
                  >
                    {submitting ? (
                      <>
                        <Loader2
                          data-icon="inline-start"
                          aria-hidden="true"
                          className="animate-spin motion-reduce:animate-none"
                        />
                        Setting up…
                      </>
                    ) : (
                      <>
                        Complete Setup
                        <ArrowRight data-icon="inline-end" aria-hidden="true" />
                      </>
                    )}
                  </Button>
                )}
              </CardFooter>
            </Card>
          </form>

          <p
            aria-live="polite"
            className="text-center text-xs text-muted-foreground"
          >
            Step {currentStep} of {STEPS.length}
            <span className="sr-only">: {STEPS[currentStep - 1].title}</span>
          </p>
        </div>
      </main>
    </div>
  );
}
