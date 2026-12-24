# Chat playground

A plain page to try [`@tern-secure/chat`](../../packages/chat/README.md) against a realtime server, without the Vogat app, its database or a sign-in (VGT-131).

**Never deploy it.** Anyone can be any user here: the ID comes from the URL. The token route answers 404 outside development, and 403 when the realtime server is not on this machine and `ALLOW_REMOTE_SERVER` is not `true`. There is no `build` script on purpose.

1. In a clone of [realtime-server](https://github.com/TernSecure/realtime-server), start the server and create an app. The secret is shown once.

   ```bash
   docker compose up --build -d
   docker compose exec realtime-server node dist/cli/apps.js create "playground"
   ```

2. Copy `.env.example` to `.env` and set `TERNSECURE_REALTIME_SECRET`.
3. Run `pnpm --filter @vogat/chat-playground playground`. `pnpm dev` does not start it.
4. Open <http://localhost:3100/?user=ann> and, in another window, <http://localhost:3100/?user=bob>.

To use a deployed realtime server instead of step 1, create a separate test app on it, never use the secret of a real app, and set in `.env`:

```bash
TERNSECURE_REALTIME_SECRET=<secret of the test app>
NEXT_PUBLIC_SOCKET_URL=https://realtime.ternsecure.com
ALLOW_REMOTE_SERVER=true
```

Rooms and messages are stored on that server, separate from its other apps.
