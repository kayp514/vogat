"use client";

import { useState } from "react";
import { BookUser, Loader2, Pencil, Search, Trash2, UserPlus } from "lucide-react";
import { deleteSharedContact, saveSharedContact } from "@/app/(shell)/admin/contacts/actions";
import { ContactDialog } from "@/components/contacts/contact-dialog";
import { DeleteContactDialog } from "@/components/contacts/delete-contact-dialog";
import { PageHeader, PageWrapper } from "@/components/page-layout";
import { Button } from "@/components/ui/button";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useAddressBook } from "@/hooks/use-address-book";
import { useDebounce } from "@/hooks/use-debounce";
import type { Contact } from "@/lib/contacts";
import { formatPhone } from "@/lib/phone";

/** The admin page of the contacts that every member of the organization sees. */
export function SharedDirectory() {
  const [searchQuery, setSearchQuery] = useState("");
  const query = useDebounce(searchQuery.trim());
  const { contacts, status, refetch, hasNextPage, fetchNextPage, isFetchingNextPage } = useAddressBook("shared", query);
  // Kept while a dialog closes, so that its text doesn't change on the way out.
  const [contact, setContact] = useState<Contact | null>(null);
  const [dialog, setDialog] = useState<"save" | "delete" | null>(null);

  const open = (next: "save" | "delete", target: Contact | null) => {
    setContact(target);
    setDialog(next);
  };
  const close = () => setDialog(null);
  const addButton = (
    <Button onClick={() => open("save", null)}>
      <UserPlus aria-hidden="true" />
      Add Contact
    </Button>
  );

  return (
    <PageWrapper>
      <PageHeader
        title="Shared Directory"
        description="Contacts that every member of your organization can see and call."
        actions={addButton}
      />

      <div className="relative max-w-sm">
        <Search aria-hidden="true" className="absolute left-2.5 top-2.5 size-4 text-muted-foreground" />
        <Input
          type="search"
          aria-label="Search the shared directory"
          autoComplete="off"
          placeholder="Search by name, number or email…"
          className="pl-8"
          value={searchQuery}
          onChange={(event) => setSearchQuery(event.target.value)}
        />
      </div>

      {status === "pending" ? (
        <div role="status" aria-label="Loading contacts" className="flex flex-col gap-2">
          {[0, 1, 2].map((row) => (
            <Skeleton key={row} className="h-12 w-full" />
          ))}
        </div>
      ) : status === "error" && contacts.length === 0 ? (
        <Empty className="border">
          <EmptyHeader>
            <EmptyTitle>Could not load the contacts</EmptyTitle>
            <EmptyDescription>Check your connection and try again.</EmptyDescription>
          </EmptyHeader>
          <EmptyContent>
            <Button variant="outline" onClick={() => void refetch()}>
              Try Again
            </Button>
          </EmptyContent>
        </Empty>
      ) : contacts.length === 0 ? (
        <Empty className="border">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <BookUser aria-hidden="true" />
            </EmptyMedia>
            <EmptyTitle>{query ? "No contacts match your search" : "No shared contacts yet"}</EmptyTitle>
            <EmptyDescription>
              {query ? "Try another name, number or email." : "Add suppliers, partners or customers that everyone calls."}
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : (
        <div className="rounded-md border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Name</TableHead>
                <TableHead>Phone numbers</TableHead>
                <TableHead>Emails</TableHead>
                <TableHead>
                  <span className="sr-only">Actions</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {contacts.map((row) => (
                <TableRow key={row.id}>
                  <TableCell className="max-w-60 truncate font-medium">{row.name}</TableCell>
                  <TableCell className="tabular-nums">
                    {row.phones.map(({ id, number }) => (
                      <div key={id}>{formatPhone(number)}</div>
                    ))}
                  </TableCell>
                  <TableCell className="max-w-72">
                    {row.emails.map(({ id, email }) => (
                      <div key={id} className="truncate">
                        {email}
                      </div>
                    ))}
                  </TableCell>
                  <TableCell className="text-right whitespace-nowrap">
                    <Button variant="ghost" size="icon" aria-label={`Edit ${row.name}`} onClick={() => open("save", row)}>
                      <Pencil aria-hidden="true" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label={`Delete ${row.name}`}
                      onClick={() => open("delete", row)}
                    >
                      <Trash2 aria-hidden="true" />
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}

      {hasNextPage && (
        <div className="flex justify-center">
          <Button variant="outline" size="sm" disabled={isFetchingNextPage} onClick={() => void fetchNextPage()}>
            {isFetchingNextPage && <Loader2 aria-hidden="true" className="animate-spin" />}
            {isFetchingNextPage ? "Loading More…" : "Load More"}
          </Button>
        </div>
      )}

      <ContactDialog
        contact={contact}
        open={dialog === "save"}
        onOpenChange={close}
        description="Every member of your organization can see this contact."
        save={saveSharedContact}
      />
      {contact && (
        <DeleteContactDialog
          contact={contact}
          open={dialog === "delete"}
          onOpenChange={close}
          description="This removes the contact for every member of your organization. You can’t undo it."
          remove={deleteSharedContact}
        />
      )}
    </PageWrapper>
  );
}
