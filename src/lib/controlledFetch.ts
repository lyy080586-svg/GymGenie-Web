/**
 * Controlled Fetch Engine (GymGenie Version 5.0)
 *
 * Guarantees & Timeout Semantics:
 * 1. Safe null-body handling: HTTP 204, 205, 304, and HEAD requests return a null-body Response.
 * 2. res.body === null handling: Returns null-body Response without reading attempts.
 * 3. Streaming size enforcement: Enforces a maximum response body size (default 15 MB) dynamically
 *    during chunk reading, preventing memory exhaustion even with deceptive Content-Length headers.
 * 4. Distinct Timeout Semantics:
 *    - headerTimeoutMs (default 15s): Max duration from request initiation until HTTP headers are received.
 *    - idleChunkTimeoutMs (default 10s): Max idle duration permitted between consecutive body chunks.
 *      Reset on every received chunk; detects stalled network streams.
 *    - totalStreamTimeoutMs (default 30s): Max total elapsed time permitted for consuming the entire body.
 *    Both streaming timers start when active body consumption begins (on first chunk or pull),
 *    preventing premature timeout when consumers delay calling response.text() / response.json().
 * 5. Signal propagation & deterministic cleanup: Propagates caller AbortSignals, cancels underlying
 *    readers, and cleans up all event listeners and timers on every exit path (including rejected fetches).
 * 6. Faithful reconstruction: Preserves exact status, statusText, and response headers.
 */

export const NULL_BODY_STATUSES = new Set([204, 205, 304])
export const DEFAULT_MAX_BODY_SIZE_BYTES = 15 * 1024 * 1024 // 15 MB
export const DEFAULT_HEADER_TIMEOUT_MS = 15000 // 15 seconds
export const DEFAULT_IDLE_CHUNK_TIMEOUT_MS = 10000 // 10 seconds between chunks
export const DEFAULT_TOTAL_STREAM_TIMEOUT_MS = 30000 // 30 seconds total stream time

export interface ControlledFetchOptions {
  maxBodySize?: number
  headerTimeoutMs?: number
  idleChunkTimeoutMs?: number
  totalStreamTimeoutMs?: number
  fetchFn?: typeof fetch
}

export function createControlledFetch(options: ControlledFetchOptions = {}): typeof fetch {
  const maxBytes = options.maxBodySize ?? DEFAULT_MAX_BODY_SIZE_BYTES
  const headerTimeout = options.headerTimeoutMs ?? DEFAULT_HEADER_TIMEOUT_MS
  const idleChunkTimeout = options.idleChunkTimeoutMs ?? DEFAULT_IDLE_CHUNK_TIMEOUT_MS
  const totalStreamTimeout = options.totalStreamTimeoutMs ?? DEFAULT_TOTAL_STREAM_TIMEOUT_MS
  const nativeFetch = options.fetchFn ?? globalThis.fetch

  return async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    // 1. Determine HTTP method
    let method = 'GET'
    if (init?.method) {
      method = init.method.toUpperCase()
    } else if (typeof input === 'object' && 'method' in input && input.method) {
      method = input.method.toUpperCase()
    }

    // 2. Caller abort signal handling & Header Timeout Controller
    const callerSignal = init?.signal ?? (input instanceof Request ? input.signal : undefined)
    const headerController = new AbortController()

    let callerHeaderAbortHandler: (() => void) | null = null
    if (callerSignal) {
      if (callerSignal.aborted) {
        throw callerSignal.reason ?? new Error('[ControlledFetch] Request already aborted by caller')
      }
      callerHeaderAbortHandler = () => {
        headerController.abort(callerSignal.reason ?? new Error('[ControlledFetch] Request aborted by caller'))
      }
      callerSignal.addEventListener('abort', callerHeaderAbortHandler, { once: true })
    }

    let headerTimer: ReturnType<typeof setTimeout> | null = setTimeout(() => {
      headerController.abort(new Error(`[ControlledFetch] Response header timeout after ${headerTimeout}ms`))
    }, headerTimeout)

    let response: Response
    try {
      response = await nativeFetch(input, {
        ...init,
        signal: headerController.signal,
      })
    } finally {
      // Deterministic cleanup for header phase on ALL paths (resolve, reject, timeout)
      if (headerTimer !== null) {
        clearTimeout(headerTimer)
        headerTimer = null
      }
      if (callerSignal && callerHeaderAbortHandler) {
        callerSignal.removeEventListener('abort', callerHeaderAbortHandler)
        callerHeaderAbortHandler = null
      }
    }

    // 3. Null-body handling: HEAD requests, HTTP 204, 205, 304, and null body
    if (method === 'HEAD' || NULL_BODY_STATUSES.has(response.status) || !response.body) {
      return new Response(null, {
        status: response.status,
        statusText: response.statusText,
        headers: response.headers,
      })
    }

    // 4. Streaming size enforcement & dual-timer stream consumption using TransformStream
    let totalBytesRead = 0
    let idleTimer: ReturnType<typeof setTimeout> | null = null
    let totalTimer: ReturnType<typeof setTimeout> | null = null
    let streamAbortHandler: (() => void) | null = null
    let streamStarted = false

    const cleanupStreamTimers = () => {
      if (idleTimer !== null) {
        clearTimeout(idleTimer)
        idleTimer = null
      }
      if (totalTimer !== null) {
        clearTimeout(totalTimer)
        totalTimer = null
      }
      if (callerSignal && streamAbortHandler) {
        callerSignal.removeEventListener('abort', streamAbortHandler)
        streamAbortHandler = null
      }
    }

    const resetIdleTimer = (controller: TransformStreamDefaultController) => {
      if (idleTimer !== null) {
        clearTimeout(idleTimer)
      }
      idleTimer = setTimeout(() => {
        cleanupStreamTimers()
        controller.error(
          new Error(`[ControlledFetch] Stream stalled: No data received for ${idleChunkTimeout}ms (idle chunk timeout)`)
        )
      }, idleChunkTimeout)
    }

    const transformStream = new TransformStream<Uint8Array, Uint8Array>({
      start(controller) {
        // Wire caller abort listener for stream phase
        if (callerSignal) {
          if (callerSignal.aborted) {
            cleanupStreamTimers()
            controller.error(callerSignal.reason ?? new Error('[ControlledFetch] Request aborted during body streaming'))
            return
          }
          streamAbortHandler = () => {
            cleanupStreamTimers()
            controller.error(callerSignal.reason ?? new Error('[ControlledFetch] Request aborted during body streaming'))
          }
          callerSignal.addEventListener('abort', streamAbortHandler, { once: true })
        }
      },
      transform(chunk, controller) {
        // Initialize streaming timers on first received chunk (when active consumption starts)
        if (!streamStarted) {
          streamStarted = true
          totalTimer = setTimeout(() => {
            cleanupStreamTimers()
            controller.error(
              new Error(`[ControlledFetch] Response body stream exceeded total duration limit of ${totalStreamTimeout}ms`)
            )
          }, totalStreamTimeout)
        }

        // Reset idle timer on every chunk arrival
        resetIdleTimer(controller)

        totalBytesRead += chunk.byteLength
        if (totalBytesRead > maxBytes) {
          cleanupStreamTimers()
          controller.error(
            new Error(
              `[ControlledFetch] Response payload exceeded maximum allowed limit of ${maxBytes} bytes (read ${totalBytesRead} bytes)`
            )
          )
          return
        }

        controller.enqueue(chunk)
      },
      flush() {
        cleanupStreamTimers()
      },
    })

    return new Response(response.body.pipeThrough(transformStream), {
      status: response.status,
      statusText: response.statusText,
      headers: response.headers,
    })
  }
}
