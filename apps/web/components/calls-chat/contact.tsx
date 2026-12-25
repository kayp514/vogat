"use client";

import { useState, type ReactNode } from "react";
import { Loader2, Search, UserPlus, Users, X } from "lucide-react";
import { toast } from "sonner";
import { useCreateRoom, useRooms } from "@tern-secure/chat/nextjs";
import { useRealtimeClient } from "@tern-secure/realtime/nextjs";
import { savePersonalContact } from "@/app/(shell)/contacts/actions";
import { useUserData } from "@/app/(shell)/providers/AppProviders";
import { ContactButton } from "@/components/calls-chat/chat-buttons";
import { EmptyState, ErrorDisplay, Loading } from "@/components/calls-chat/chat-component-state";
import { ContactFilters, type ContactFilter } from "@/components/calls-chat/chat-filters";
import { ContactDialog } from "@/components/contacts/contact-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import { useAddressBook } from "@/hooks/use-address-book";
import { useDebounce } from "@/hooks/use-debounce";
import { useMembers } from "@/hooks/use-members";
import { chatErrorMessage, describeRoom } from "@/lib/calls-chat/rooms";
import type { Contact as AddressBookContact, ContactScope } from "@/lib/contacts";
import { formatPhone } from "@/lib/phone";

interface ContactProps {
  selectedRoomId: string | null;
  selectedContactId: string | null;
  onSelectRoom: (roomId: string) => void;
  onSelectContact: (contact: AddressBookContact) => void;
}

/** Members of the organization, its shared contacts and the user's own ones. */
export function Contact({ selectedRoomId, selectedContactId, onSelectRoom, onSelectContact }: ContactProps) {
  const [activeFilter, setActiveFilter] = useState<ContactFilter>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [isAdding, setIsAdding] = useState(false);
  const query = useDebounce(searchQuery.trim());
  const book = { query, selectedContactId, onSelectContact };
  const shows = (filter: ContactFilter) => activeFilter === "all" || activeFilter === filter;

  return (
    <>
      <div className="p-3 border-b bg-background/80 backdrop-blur-xs sticky top-0 z-10">
        <div className="flex items-center gap-2">
          <div className="relative flex-1">
            <Search
              aria-hidden="true"
              className="absolute left-2.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground"
            />
            <Input
              aria-label="Search contacts"
              autoComplete="off"
              placeholder="Search contacts…"
              className="pl-8 h-9 text-sm"
              value={searchQuery}
              onChange={(event) => setSearchQuery(event.target.value)}
            />
            {searchQuery && (
              <Button
                variant="ghost"
                size="icon"
                className="absolute right-1 top-1/2 -translate-y-1/2 h-6 w-6"
                aria-label="Clear Search"
                onClick={() => setSearchQuery("")}
              >
                <X aria-hidden="true" className="h-3 w-3" />
              </Button>
            )}
          </div>
          <Button
            variant="outline"
            size="icon"
            className="h-8 w-8 shrink-0"
            aria-label="Add Contact"
            onClick={() => setIsAdding(true)}
          >
            <UserPlus aria-hidden="true" className="h-4 w-4" />
          </Button>
        </div>
      </div>

      <ContactFilters activeFilter={activeFilter} setActiveFilter={setActiveFilter} />

      {/* The viewport's own wrapper is a table, which long names would widen past the column. */}
      <ScrollArea className="h-[calc(100vh-300px)] [&>[data-slot=scroll-area-viewport]>div]:block!">
        <div className="flex flex-col gap-4 p-2 pb-4">
          {shows("members") && (
            <MemberSection query={query} selectedRoomId={selectedRoomId} onSelectRoom={onSelectRoom} />
          )}
          {shows("shared") && <AddressBookSection scope="shared" {...book} />}
          {shows("personal") && (
            <AddressBookSection scope="personal" {...book} onAdd={() => setIsAdding(true)} />
          )}
        </div>
      </ScrollArea>

      <ContactDialog
        contact={null}
        open={isAdding}
        onOpenChange={setIsAdding}
        description="Only you can see your personal contacts."
        save={savePersonalContact}
        onSaved={onSelectContact}
      />
    </>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section aria-label={title}>
      <h3 className="px-3 py-1 text-xs font-medium text-muted-foreground">{title}</h3>
      {children}
    </section>
  );
}

interface MemberSectionProps {
  query: string;
  selectedRoomId: string | null;
  onSelectRoom: (roomId: string) => void;
}

/** Selecting a member opens the direct chat with them. */
function MemberSection({ query, selectedRoomId, onSelectRoom }: MemberSectionProps) {
  const { uid: ownUid } = useUserData();
  const { clientId } = useRealtimeClient();
  const { members, directory, isPending, isError, refetch } = useMembers();
  const { rooms } = useRooms();
  const { openDirect } = useCreateRoom();
  const [openingUid, setOpeningUid] = useState<string | null>(null);

  const selectedRoom = rooms.find(({ id }) => id === selectedRoomId);
  const selectedUid = selectedRoom && describeRoom(selectedRoom, clientId, directory).person?.uid;
  const needle = query.toLowerCase();
  const others = members.filter(({ uid }) => uid !== ownUid);
  const shown = others.filter(
    ({ name, email }) => name.toLowerCase().includes(needle) || email.toLowerCase().includes(needle),
  );

  const openChat = async (uid: string) => {
    setOpeningUid(uid);
    try {
      onSelectRoom((await openDirect(uid)).id);
    } catch (error) {
      toast.error("Could not start the conversation", { description: chatErrorMessage(error) });
    } finally {
      setOpeningUid(null);
    }
  };

  return (
    <Section title="Members">
      {isPending ? (
        <Loading message="Loading…" />
      ) : isError ? (
        <ErrorDisplay message="Could not load the members" onRetry={() => void refetch()} />
      ) : shown.length === 0 ? (
        <EmptyState icon={Users} message={others.length === 0 ? "No other members" : "No members match your search"} />
      ) : (
        <ul className="flex flex-col gap-1">
          {shown.map(({ uid, name, email, avatar }) => (
            <li key={uid}>
              <ContactButton
                name={name}
                avatar={avatar}
                email={email}
                isSelected={uid === selectedUid}
                disabled={openingUid !== null}
                onSelect={() => void openChat(uid)}
              />
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}

const BOOKS: Record<ContactScope, { title: string; empty: string }> = {
  shared: { title: "Shared directory", empty: "No shared contacts yet" },
  personal: { title: "Personal contacts", empty: "No personal contacts yet" },
};

interface AddressBookSectionProps {
  scope: ContactScope;
  query: string;
  selectedContactId: string | null;
  onSelectContact: (contact: AddressBookContact) => void;
  onAdd?: () => void;
}

function AddressBookSection({ scope, query, selectedContactId, onSelectContact, onAdd }: AddressBookSectionProps) {
  const { contacts, status, refetch, hasNextPage, fetchNextPage, isFetchingNextPage } = useAddressBook(scope, query);
  const { title, empty } = BOOKS[scope];

  return (
    <Section title={title}>
      {status === "pending" ? (
        <Loading message="Loading…" />
      ) : status === "error" && contacts.length === 0 ? (
        <ErrorDisplay message="Could not load the contacts" onRetry={() => void refetch()} />
      ) : contacts.length === 0 ? (
        <EmptyState
          icon={Users}
          message={query ? "No contacts match your search" : empty}
          action={!query && onAdd ? { label: "Add Contact", icon: UserPlus, onClick: onAdd } : undefined}
        />
      ) : (
        <ul className="flex flex-col gap-1">
          {contacts.map((contact) => (
            <li key={contact.id}>
              <ContactButton
                name={contact.name}
                email={contact.emails[0]?.email}
                phoneNumber={contact.phones[0] && formatPhone(contact.phones[0].number)}
                isSelected={contact.id === selectedContactId}
                onSelect={() => onSelectContact(contact)}
              />
            </li>
          ))}
        </ul>
      )}
      {hasNextPage && (
        <div className="flex justify-center pt-4 pb-2">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => void fetchNextPage()}
            disabled={isFetchingNextPage}
            className="text-muted-foreground"
          >
            {isFetchingNextPage && <Loader2 aria-hidden="true" className="animate-spin" />}
            {isFetchingNextPage ? "Loading More…" : "Load More"}
          </Button>
        </div>
      )}
    </Section>
  );
}
