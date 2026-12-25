"use client";

import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import type { DirectoryMember } from "@/lib/calls-chat/directory";
import { fetcher } from "@/lib/calls-chat/fetcher";

const NO_MEMBERS: DirectoryMember[] = [];

/** The organization's active members, including the signed-in user. */
export function useMembers() {
  const { data, isPending, isError, refetch } = useQuery<{ members: DirectoryMember[] }>({
    queryKey: ["members"],
    queryFn: () => fetcher("/api/members"),
    staleTime: 5 * 60 * 1000,
  });
  const members = data?.members ?? NO_MEMBERS;
  const directory = useMemo(() => new Map(members.map((member) => [member.uid, member])), [members]);

  return { members, directory, isPending, isError, refetch };
}
