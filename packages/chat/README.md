# @tern-secure/chat

Rooms, messages and receipts for a signed-in user, on the [chat API](https://github.com/TernSecure/realtime-server/blob/main/docs/chat-api.md) of the realtime server (VGT-131). Private for now.

| Path | What |
| --- | --- |
| `src/core` | Requests, and a store with the user's rooms and messages. No React. |
| `src/nextjs/client` | `ChatProvider`, `useRooms()`, `useRoom()`, `useCreateRoom()`. Client components. |
| `test` | Unit tests for the core with a fake server. |

Only `@tern-secure/chat/nextjs` is exported. The package renders no UI. To try it, use the [chat playground](../../apps/chat-playground/README.md).

```tsx
import { ChatProvider, useCreateRoom, useRoom, useRooms } from "@tern-secure/chat/nextjs";

<RealtimeProvider url={url} clientId={userId}>
  <ChatProvider>{children}</ChatProvider>
</RealtimeProvider>;

const { rooms, typing, hasMore, loadMore, setFavorite } = useRooms();
const { messages, pending, send, loadOlder, setTyping } = useRoom(roomId);
const { openDirect, createGroup, send: sendFirst } = useCreateRoom();
```

## Good to know

- `ChatProvider` makes no requests until one of the hooks is used.
- `useRoom` marks messages as read while the page is visible. Pass `{ isViewed: false }` when the room is mounted but not on screen.
- `send` works offline. The message is in `pending` until the server has it. Pending messages are kept in memory only: a page reload loses them.
- Other actions reject with a `ChatError` when there is no connection, and are not repeated. After `timeout` or `not_connected` the server may still have made the change.
- After a reconnect, `messages` starts again with the latest 50 to 100, because edits and deletions of older ones may have been missed.
- `room` is null when the room is not in the loaded part of the list. The API can't load a single room.

```bash
pnpm --filter @tern-secure/chat test        # vitest
pnpm --filter @tern-secure/chat typecheck
pnpm --filter @tern-secure/chat lint
```
