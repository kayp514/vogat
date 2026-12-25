"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { Loader2, Plus, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Field, FieldError, FieldGroup, FieldLabel, FieldLegend, FieldSet } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useRefreshAddressBook } from "@/hooks/use-address-book";
import {
  CONTACT_TYPES,
  MAX_ROWS,
  parseContactInput,
  type Contact,
  type ContactErrors,
  type ContactInput,
  type ContactResult,
} from "@/lib/contacts";
import { formatPhone } from "@/lib/phone";

interface ContactFormProps {
  /** Null for a new contact. */
  contact: Contact | null;
  save: (id: string | null, input: ContactInput) => Promise<ContactResult>;
  onSaved?: (contact: Contact) => void;
}

interface ContactDialogProps extends ContactFormProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  description: string;
}

export function ContactDialog({ open, onOpenChange, description, onSaved, ...form }: ContactDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90svh] overflow-y-auto overscroll-contain sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{form.contact ? "Edit Contact" : "Add New Contact"}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        <ContactForm
          {...form}
          onCancel={() => onOpenChange(false)}
          onSaved={(contact) => {
            onOpenChange(false);
            onSaved?.(contact);
          }}
        />
      </DialogContent>
    </Dialog>
  );
}

function ContactForm({ contact, save, onSaved, onCancel }: ContactFormProps & { onCancel: () => void }) {
  const refresh = useRefreshAddressBook();
  const formRef = useRef<HTMLFormElement>(null);
  const [givenName, setGivenName] = useState(contact?.givenName ?? "");
  const [familyName, setFamilyName] = useState(contact?.familyName ?? "");
  const [phones, setPhones] = useState<Row[]>(() =>
    contact
      ? contact.phones.map(({ id, type, number }) => ({ id, type, value: formatPhone(number) }))
      : [{ type: "mobile", value: "" }],
  );
  const [emails, setEmails] = useState<Row[]>(() =>
    contact ? contact.emails.map(({ id, type, email }) => ({ id, type, value: email })) : [{ type: "work", value: "" }],
  );
  const [errors, setErrors] = useState<ContactErrors>({});
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    formRef.current?.querySelector<HTMLElement>("[aria-invalid=true]")?.focus();
  }, [errors]);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (isSaving) return;
    const input: ContactInput = {
      givenName,
      familyName,
      phones: phones.map(({ value, ...row }) => ({ ...row, number: value })),
      emails: emails.map(({ value, ...row }) => ({ ...row, email: value })),
    };
    const parsed = parseContactInput(input);
    if (!parsed.ok) return setErrors(parsed.errors);

    setIsSaving(true);
    try {
      const result = await save(contact?.id ?? null, input);
      if (!result.ok) return setErrors(result.errors);
      refresh();
      toast.success(contact ? "Contact saved" : "Contact added");
      onSaved?.(result.contact);
    } catch {
      setErrors({ form: "Could not save the contact. Check your connection and try again." });
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <form ref={formRef} onSubmit={submit} noValidate className="flex flex-col gap-6">
      <FieldGroup className="gap-6">
        <div className="flex flex-col gap-3">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field data-invalid={!!errors.name}>
              <FieldLabel htmlFor="contact-given-name">First name</FieldLabel>
              <Input
                id="contact-given-name"
                name="given-name"
                autoComplete="off"
                maxLength={64}
                aria-invalid={!!errors.name}
                aria-describedby={errors.name ? "contact-name-error" : undefined}
                value={givenName}
                onChange={(event) => setGivenName(event.target.value)}
              />
            </Field>
            <Field data-invalid={!!errors.name}>
              <FieldLabel htmlFor="contact-family-name">Last name</FieldLabel>
              <Input
                id="contact-family-name"
                name="family-name"
                autoComplete="off"
                maxLength={64}
                value={familyName}
                onChange={(event) => setFamilyName(event.target.value)}
              />
            </Field>
          </div>
          <FieldError id="contact-name-error">{errors.name}</FieldError>
        </div>
        <RowsField kind="phones" rows={phones} onChange={setPhones} errors={errors} />
        <RowsField kind="emails" rows={emails} onChange={setEmails} errors={errors} />
        <FieldError>{errors.form}</FieldError>
      </FieldGroup>
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit" disabled={isSaving}>
          {isSaving && <Loader2 aria-hidden="true" className="animate-spin" />}
          {contact ? "Save Contact" : "Add Contact"}
        </Button>
      </DialogFooter>
    </form>
  );
}

interface Row {
  id?: string;
  type: string;
  value: string;
}

const ROW_KINDS = {
  phones: {
    legend: "Phone numbers",
    noun: "phone number",
    add: "Add Number",
    input: { type: "tel", inputMode: "tel", placeholder: "+1 514 555 0100…" },
  },
  emails: {
    legend: "Emails",
    noun: "email",
    add: "Add Email",
    input: { type: "email", inputMode: "email", placeholder: "name@example.com…", spellCheck: false },
  },
} as const;

interface RowsFieldProps {
  kind: keyof typeof ROW_KINDS;
  rows: Row[];
  onChange: (rows: Row[]) => void;
  errors: ContactErrors;
}

function RowsField({ kind, rows, onChange, errors }: RowsFieldProps) {
  const { legend, noun, add, input } = ROW_KINDS[kind];
  const change = (index: number, update: Partial<Row>) =>
    onChange(rows.map((row, at) => (at === index ? { ...row, ...update } : row)));

  return (
    <FieldSet className="gap-3">
      <FieldLegend variant="label" className="mb-0">
        {legend}
      </FieldLegend>
      {rows.map(({ type, value }, index) => {
        const error = errors[`${kind}.${index}`];
        const errorId = `contact-${kind}-${index}-error`;
        const name = `${noun} ${index + 1}`;
        return (
          <Field key={index} data-invalid={!!error} className="gap-2">
            <div className="flex items-center gap-2">
              <Select value={type} onValueChange={(next) => change(index, { type: next })}>
                <SelectTrigger className="w-28 shrink-0 capitalize" aria-label={`Type of ${name}`}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectGroup>
                    {[...new Set([...CONTACT_TYPES, type])].map((option) => (
                      <SelectItem key={option} value={option} className="capitalize">
                        {option}
                      </SelectItem>
                    ))}
                  </SelectGroup>
                </SelectContent>
              </Select>
              <Input
                {...input}
                name={`${kind}-${index}`}
                autoComplete="off"
                aria-label={name[0].toUpperCase() + name.slice(1)}
                aria-invalid={!!error}
                aria-describedby={error ? errorId : undefined}
                value={value}
                onChange={(event) => change(index, { value: event.target.value })}
              />
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label={`Remove ${name}`}
                onClick={() => onChange(rows.filter((_, at) => at !== index))}
              >
                <X aria-hidden="true" />
              </Button>
            </div>
            <FieldError id={errorId}>{error}</FieldError>
          </Field>
        );
      })}
      {rows.length < MAX_ROWS && (
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="self-start"
          onClick={() => onChange([...rows, { type: "work", value: "" }])}
        >
          <Plus aria-hidden="true" />
          {add}
        </Button>
      )}
    </FieldSet>
  );
}
