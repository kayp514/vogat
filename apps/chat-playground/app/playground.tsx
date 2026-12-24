"use client";

import { useState, type FormEvent } from "react";
import { RealtimeProvider, useRealtimeClient } from "@tern-secure/realtime/nextjs";
import { ChatError, ChatProvider, useCreateRoom, useRoom, useRooms, type MyRoom } from "@tern-secure/chat/nextjs";
import { SOCKET_URL } from "./socket-url";

export function Playground({ userId }: { userId: string }) {
  return (
    <RealtimeProvider
      url={SOCKET_URL}
      clientId={userId}
      tokenUrl={`/api/token?user=${encodeURIComponent(userId)}`}
      fallback={<p>Connecting…</p>}
    >
      <ChatProvider>
        <Chat userId={userId} />
      </ChatProvider>
    </RealtimeProvider>
  );
}

function titleOf(room: MyRoom, userId: string) {
  const others = room.members.filter((member) => member.userId !== userId && !member.leftAt);
  return room.title ?? (others.map((member) => member.name ?? member.userId).join(", ") || "Empty group");
}

function Chat({ userId }: { userId: string }) {
  const { isConnected } = useRealtimeClient();
  const { rooms, status, error, hasMore, isLoadingMore, loadMore, setFavorite } = useRooms();
  const { openDirect, createGroup } = useCreateRoom();
  const [roomId, setRoomId] = useState<string | null>(null);
  const [problem, setProblem] = useState("");

  async function run(action: () => Promise<unknown>) {
    setProblem("");
    try {
      await action();
    } catch (cause) {
      setProblem(cause instanceof ChatError ? `${cause.code}: ${cause.message}` : "Unexpected error");
    }
  }

  function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const userIds = String(form.get("userIds")).split(",").map((id) => id.trim()).filter(Boolean);
    const title = String(form.get("title")).trim();
    void run(async () => {
      const room = userIds.length === 1 && !title ? await openDirect(userIds[0]) : await createGroup(userIds, title || undefined);
      setRoomId(room.id);
    });
  }

  return (
    <main>
      <h1>
        {userId} <small data-testid="connection">{isConnected ? "connected" : "disconnected"}</small>
      </h1>
      <p role="alert">{problem}</p>
      <form onSubmit={create}>
        <label>
          User IDs, with commas <input name="userIds" required />
        </label>{" "}
        <label>
          Group title <input name="title" />
        </label>{" "}
        <button>Create room</button>
      </form>

      <div style={{ display: "flex", gap: 32 }}>
        <section style={{ minWidth: 280 }}>
          <h2>Rooms ({error?.code ?? status})</h2>
          <ul data-testid="rooms">
            {rooms.map((room) => (
              <li key={room.id} data-testid="room">
                <button onClick={() => setRoomId(room.id)} aria-pressed={room.id === roomId}>
                  {titleOf(room, userId)} [{room.unreadCount}]
                </button>{" "}
                <button
                  aria-label={`Favorite ${titleOf(room, userId)}`}
                  aria-pressed={room.favorite}
                  onClick={() => void run(() => setFavorite(room.id, !room.favorite))}
                >
                  {room.favorite ? "★" : "☆"}
                </button>
                <div>{room.lastMessage?.deletedAt ? "(deleted)" : room.lastMessage?.body}</div>
              </li>
            ))}
          </ul>
          {hasMore && (
            <button disabled={isLoadingMore} onClick={() => void run(loadMore)}>
              More rooms
            </button>
          )}
        </section>
        {roomId && <OpenRoom key={roomId} roomId={roomId} userId={userId} run={run} />}
      </div>
    </main>
  );
}

function OpenRoom({
  roomId,
  userId,
  run,
}: {
  roomId: string;
  userId: string;
  run: (action: () => Promise<unknown>) => Promise<void>;
}) {
  const chat = useRoom(roomId);
  const [body, setBody] = useState("");
  const { room } = chat;

  const readBy = (createdAt: string) =>
    room?.members.filter((member) => member.userId !== userId && (member.lastReadAt ?? "") >= createdAt).length ?? 0;

  return (
    <section style={{ flex: 1 }}>
      <h2>
        {room ? titleOf(room, userId) : roomId} ({chat.error?.code ?? chat.status})
      </h2>
      {room?.type === "group" && (
        <div>
          Members:{" "}
          {room.members
            .filter((member) => !member.leftAt)
            .map((member) => (
              <span key={member.userId}>
                {member.userId} ({member.role}){" "}
                {member.userId !== userId && (
                  <button onClick={() => void run(() => chat.removeMember(member.userId))}>Remove {member.userId}</button>
                )}{" "}
              </span>
            ))}
          <button
            onClick={() => {
              const added = window.prompt("User ID");
              if (added) void run(() => chat.addMembers([added]));
            }}
          >
            Add member
          </button>{" "}
          <button onClick={() => void run(chat.leave)}>Leave</button>
        </div>
      )}
      {chat.hasOlder && chat.status === "ready" && (
        <button disabled={chat.isLoadingOlder} onClick={() => void run(chat.loadOlder)}>
          Older messages
        </button>
      )}
      <ol data-testid="messages">
        {chat.messages.map((message) => (
          <li key={message.id} data-testid="message">
            <b>{message.senderId ?? "system"}</b>: {message.deletedAt ? "(deleted)" : message.body}
            {message.editedAt && !message.deletedAt && " (edited)"}
            {message.senderId === userId && !message.deletedAt && (
              <>
                {" "}
                <small>read by {readBy(message.createdAt)}</small>{" "}
                <button
                  onClick={() => {
                    const edited = window.prompt("Edit", message.body);
                    if (edited) void run(() => chat.edit(message.id, edited));
                  }}
                >
                  Edit
                </button>{" "}
                <button onClick={() => void run(() => chat.remove(message.id))}>Delete</button>
              </>
            )}
          </li>
        ))}
        {chat.pending.map((message) => (
          <li key={message.clientMessageId} data-testid="pending">
            {message.body} <small>{message.error ?? message.status}</small>
            {message.status === "failed" && (
              <>
                {" "}
                <button onClick={() => chat.retry(message.clientMessageId)}>Retry</button>{" "}
                <button onClick={() => chat.discard(message.clientMessageId)}>Discard</button>
              </>
            )}
          </li>
        ))}
      </ol>
      <p data-testid="typing">{chat.typingUserIds.length > 0 && `${chat.typingUserIds.join(", ")} typing…`}</p>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (!body.trim()) return;
          chat.send(body);
          setBody("");
        }}
      >
        <label>
          Message{" "}
          <input
            value={body}
            onChange={(event) => {
              setBody(event.target.value);
              chat.setTyping(event.target.value !== "");
            }}
          />
        </label>{" "}
        <button>Send</button>
      </form>
    </section>
  );
}
