import type { ChatErrorCode, ChatRequests } from './types'

export class ChatError extends Error {
  readonly name = 'ChatError'
  constructor(
    readonly code: ChatErrorCode,
    message: string
  ) {
    super(message)
  }
}

/** Trying the same thing again later can work. */
export const isTemporary = (error: ChatError) =>
  error.code === 'rate_limited' ||
  error.code === 'server_error' ||
  error.code === 'timeout' ||
  error.code === 'not_connected'

export const REPLY_TIMEOUT_MS = 15_000

interface Reply {
  requestId: string
  ok: boolean
  data?: unknown
  error?: { code: ChatErrorCode; message: string }
}

interface Waiting {
  resolve: (data: never) => void
  reject: (error: ChatError) => void
  timer: ReturnType<typeof setTimeout>
}

/** Sends requests and matches each one to its `chat:reply`. */
export class RequestClient {
  private readonly waiting = new Map<string, Waiting>()

  constructor(
    private readonly emit: (event: string, data: unknown) => void,
    private readonly canSend: () => boolean
  ) {}

  /**
   * Never sends while disconnected: the connection would queue the event and
   * send it later, after this request was reported as failed.
   */
  request<E extends keyof ChatRequests>(event: E, payload: ChatRequests[E][0]): Promise<ChatRequests[E][1]> {
    if (!this.canSend()) return Promise.reject(new ChatError('not_connected', 'Not connected to the realtime server'))
    return new Promise((resolve, reject) => {
      const requestId = crypto.randomUUID()
      const timer = setTimeout(
        () => this.take(requestId)?.reject(new ChatError('timeout', 'The realtime server did not answer')),
        REPLY_TIMEOUT_MS
      )
      this.waiting.set(requestId, { resolve, reject, timer })
      this.emit(event, { ...payload, requestId })
    })
  }

  onReply = (reply: Reply) => {
    // Unknown: the reply came after the timeout.
    const waiting = this.take(reply.requestId)
    if (!waiting) return
    if (reply.ok) waiting.resolve(reply.data as never)
    else waiting.reject(new ChatError(reply.error?.code ?? 'server_error', reply.error?.message ?? 'Unknown error'))
  }

  /** The connection dropped: no reply can come any more. */
  failAll() {
    for (const requestId of [...this.waiting.keys()]) {
      this.take(requestId)?.reject(new ChatError('not_connected', 'The connection dropped'))
    }
  }

  private take(requestId: string) {
    const waiting = this.waiting.get(requestId)
    if (waiting) clearTimeout(waiting.timer)
    this.waiting.delete(requestId)
    return waiting
  }
}
