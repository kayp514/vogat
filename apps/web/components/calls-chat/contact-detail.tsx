"use client";

import { useState } from "react";
import { ChevronLeft, Mail, Pencil, Phone, Trash2 } from "lucide-react";
import { useCall } from "@tern-secure/voice/nextjs";
import { deletePersonalContact, savePersonalContact } from "@/app/(shell)/contacts/actions";
import { useShell } from "@/components/calls-chat/call-shell";
import { ContactDialog } from "@/components/contacts/contact-dialog";
import { DeleteContactDialog } from "@/components/contacts/delete-contact-dialog";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import type { Contact } from "@/lib/contacts";
import { formatPhone } from "@/lib/phone";

interface ContactDetailProps {
  contact: Contact;
  isMobile: boolean;
  onBackToList: () => void;
  onChanged: (contact: Contact) => void;
  onDeleted: () => void;
}

/** A contact of the address book, on the right side of the chat page. */
export function ContactDetail({ contact, isMobile, onBackToList, onChanged, onDeleted }: ContactDetailProps) {
  const { callContact } = useShell();
  const { isCallActive } = useCall();
  const [dialog, setDialog] = useState<"edit" | "delete" | null>(null);
  const { name, phones, emails } = contact;
  const isPersonal = contact.scope === "personal";
  const close = () => setDialog(null);

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center gap-3 border-b px-6 py-4">
        {isMobile && (
          <Button variant="ghost" size="icon" aria-label="Back to Contacts" onClick={onBackToList}>
            <ChevronLeft aria-hidden="true" className="size-5" />
          </Button>
        )}
        <Avatar className="size-10">
          <AvatarFallback className="bg-primary/10 text-primary">{name[0]?.toUpperCase()}</AvatarFallback>
        </Avatar>
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-sm font-semibold">{name}</h2>
          <p className="truncate text-xs text-muted-foreground">
            {isPersonal ? "Personal contact, only visible to you" : "Shared directory of your organization"}
          </p>
        </div>
        {isPersonal && (
          <>
            <Button variant="ghost" size="icon" aria-label="Edit Contact" onClick={() => setDialog("edit")}>
              <Pencil aria-hidden="true" />
            </Button>
            <Button variant="ghost" size="icon" aria-label="Delete Contact" onClick={() => setDialog("delete")}>
              <Trash2 aria-hidden="true" />
            </Button>
          </>
        )}
      </div>

      <div className="flex flex-1 flex-col gap-6 overflow-y-auto p-6">
        {phones.length > 0 && (
          <section aria-label="Phone numbers">
            <h3 className="mb-2 text-xs font-medium text-muted-foreground">Phone numbers</h3>
            <ul className="flex flex-col gap-2">
              {phones.map(({ id, type, number }) => (
                <li key={id} className="flex items-center gap-3 rounded-md border p-3">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium tabular-nums">{formatPhone(number)}</p>
                    <p className="text-xs text-muted-foreground capitalize">{type}</p>
                  </div>
                  <Button
                    size="sm"
                    disabled={isCallActive}
                    aria-label={`Call ${name}, ${formatPhone(number)}`}
                    onClick={() => void callContact(number, name)}
                  >
                    <Phone aria-hidden="true" />
                    Call
                  </Button>
                </li>
              ))}
            </ul>
          </section>
        )}
        {emails.length > 0 && (
          <section aria-label="Emails">
            <h3 className="mb-2 text-xs font-medium text-muted-foreground">Emails</h3>
            <ul className="flex flex-col gap-2">
              {emails.map(({ id, type, email }) => (
                <li key={id} className="flex items-center gap-3 rounded-md border p-3">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{email}</p>
                    <p className="text-xs text-muted-foreground capitalize">{type}</p>
                  </div>
                  <Button variant="outline" size="sm" asChild>
                    <a href={`mailto:${encodeURIComponent(email)}`} aria-label={`Email ${name}, ${email}`}>
                      <Mail aria-hidden="true" />
                      Email
                    </a>
                  </Button>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>

      {isPersonal && (
        <>
          <ContactDialog
            contact={contact}
            open={dialog === "edit"}
            onOpenChange={close}
            description="Only you can see your personal contacts."
            save={savePersonalContact}
            onSaved={onChanged}
          />
          <DeleteContactDialog
            contact={contact}
            open={dialog === "delete"}
            onOpenChange={close}
            description="This removes the contact from your address book. You can’t undo it."
            remove={deletePersonalContact}
            onDeleted={onDeleted}
          />
        </>
      )}
    </div>
  );
}
