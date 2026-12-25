"use client";

import { keepPreviousData, useInfiniteQuery, useQueryClient } from "@tanstack/react-query";
import { fetcher } from "@/lib/calls-chat/fetcher";
import type { ContactPage, ContactScope } from "@/lib/contacts";

const KEY = "address-book";

/** The organization's shared contacts, or the signed-in member's own ones. */
export function useAddressBook(scope: ContactScope, query: string) {
  const { data, ...rest } = useInfiniteQuery<ContactPage>({
    queryKey: [KEY, scope, query],
    queryFn: ({ pageParam }) => {
      const params = new URLSearchParams({ scope, q: query });
      if (typeof pageParam === "string") params.set("cursor", pageParam);
      return fetcher(`/api/address-book?${params}`);
    },
    initialPageParam: null,
    getNextPageParam: (lastPage) => lastPage.nextCursor,
    placeholderData: keepPreviousData,
  });
  return { ...rest, contacts: data?.pages.flatMap((page) => page.contacts) ?? [] };
}

/** Loads the lists again after a change. */
export function useRefreshAddressBook() {
  const queryClient = useQueryClient();
  return () => void queryClient.invalidateQueries({ queryKey: [KEY] });
}
