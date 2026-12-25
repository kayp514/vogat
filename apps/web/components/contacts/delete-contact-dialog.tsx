"use client";

import { useState, type MouseEvent } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { buttonVariants } from "@/components/ui/button";
import { useRefreshAddressBook } from "@/hooks/use-address-book";
import type { Contact } from "@/lib/contacts";

interface DeleteContactDialogProps {
  contact: Contact;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  description: string;
  remove: (id: string) => Promise<boolean>;
  onDeleted?: () => void;
}

export function DeleteContactDialog({
  contact,
  open,
  onOpenChange,
  description,
  remove,
  onDeleted,
}: DeleteContactDialogProps) {
  const refresh = useRefreshAddressBook();
  const [isDeleting, setIsDeleting] = useState(false);

  const confirm = async (event: MouseEvent) => {
    // Stays open until the contact is gone.
    event.preventDefault();
    setIsDeleting(true);
    const deleted = await remove(contact.id).catch(() => false);
    setIsDeleting(false);
    if (!deleted) {
      toast.error("Could not delete the contact", { description: "Try again in a moment." });
      return;
    }
    refresh();
    toast.success("Contact deleted");
    onOpenChange(false);
    onDeleted?.();
  };

  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle className="break-words">Delete {contact.name}?</AlertDialogTitle>
          <AlertDialogDescription>{description}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={isDeleting}>Cancel</AlertDialogCancel>
          <AlertDialogAction
            className={buttonVariants({ variant: "destructive" })}
            disabled={isDeleting}
            onClick={confirm}
          >
            {isDeleting && <Loader2 aria-hidden="true" className="animate-spin" />}
            Delete Contact
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
