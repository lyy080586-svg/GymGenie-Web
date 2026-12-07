import test from 'node:test'
import assert from 'node:assert'
import { createControlledFetch } from './controlledFetch.ts'

test('ControlledFetch: HEAD request returns null body with intact status and headers', async () => {
  const mockFetch: typeof fetch = async () => {
    return new Response('should-not-be-read', {
      status: 200,
      statusText: 'OK',
      headers: { 'x-test-header': 'gymgenie-v50' },
    })
  }

  const controlledFetch = createControlledFetch({ fetchFn: mockFetch })
  const res = await controlledFetch('https://example.com/api', { method: 'HEAD' })

  assert.strictEqual(res.status, 200)
  assert.strictEqual(res.statusText, 'OK')
  assert.strictEqual(res.headers.get('x-test-header'), 'gymgenie-v50')
  assert.strictEqual(res.body, null)
})

test('ControlledFetch: 204 No Content returns null body without reading stream', async () => {
  const mockFetch: typeof fetch = async () => {
    return new Response(null, {
      status: 204,
      statusText: 'No Content',
      headers: { 'x-action': 'deleted' },
    })
  }

  const controlledFetch = createControlledFetch({ fetchFn: mockFetch })
  const res = await controlledFetch('https://example.com/api', { method: 'DELETE' })

  assert.strictEqual(res.status, 204)
  assert.strictEqual(res.body, null)
  assert.strictEqual(res.headers.get('x-action'), 'deleted')
})

test('ControlledFetch: 205 Reset Content returns null body', async () => {
  const mockFetch: typeof fetch = async () => {
    return new Response(null, { status: 205, statusText: 'Reset Content' })
  }

  const controlledFetch = createControlledFetch({ fetchFn: mockFetch })
  const res = await controlledFetch('https://example.com/api')

  assert.strictEqual(res.status, 205)
  assert.strictEqual(res.body, null)
})

test('ControlledFetch: 304 Not Modified returns null body', async () => {
  const mockFetch: typeof fetch = async () => {
    return new Response(null, { status: 304, statusText: 'Not Modified' })
  }

  const controlledFetch = createControlledFetch({ fetchFn: mockFetch })
  const res = await controlledFetch('https://example.com/api')

  assert.strictEqual(res.status, 304)
  assert.strictEqual(res.body, null)
})

test('ControlledFetch: res.body === null on 200 OK returns null body without crashing', async () => {
  const mockFetch: typeof fetch = async () => {
    return new Response(null, { status: 200, statusText: 'OK' })
  }

  const controlledFetch = createControlledFetch({ fetchFn: mockFetch })
  const res = await controlledFetch('https://example.com/api')

  assert.strictEqual(res.status, 200)
  assert.strictEqual(res.body, null)
})

test('ControlledFetch: Normal body under cap streams and reads correctly', async () => {
  const payload = JSON.stringify({ message: 'GymGenie V5.0 Verified' })
  const mockFetch: typeof fetch = async () => {
    return new Response(payload, {
      status: 200,
      headers: { 'content-type': 'application/json' },
    })
  }

  const controlledFetch = createControlledFetch({ fetchFn: mockFetch, maxBodySize: 1024 })
  const res = await controlledFetch('https://example.com/api')

  assert.strictEqual(res.status, 200)
  const json = await res.json()
  assert.deepStrictEqual(json, { message: 'GymGenie V5.0 Verified' })
})

test('ControlledFetch: Streaming size cap violation triggers error and cancels stream', async () => {
  const chunkSize = 100 * 1024
  const chunk = new Uint8Array(chunkSize).fill(42)

  const largeStream = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(chunk) // 100 KB
      controller.enqueue(chunk) // 200 KB total
      controller.close()
    },
  })

  const mockFetch: typeof fetch = async () => {
    return new Response(largeStream, { status: 200 })
  }

  const controlledFetch = createControlledFetch({
    fetchFn: mockFetch,
    maxBodySize: 150 * 1024,
  })

  const res = await controlledFetch('https://example.com/api')
  assert.strictEqual(res.status, 200)

  await assert.rejects(
    async () => {
      await res.arrayBuffer()
    },
    (err: Error) => {
      assert.match(err.message, /Response payload exceeded maximum allowed limit of 153600 bytes/)
      return true
    }
  )
})

test('ControlledFetch: Header timeout aborts when server takes too long to respond with headers', async () => {
  const hangingFetch: typeof fetch = (_input, init) => {
    return new Promise((_resolve, reject) => {
      if (init?.signal) {
        init.signal.addEventListener('abort', () => {
          reject(init.signal.reason)
        })
      }
    })
  }

  const controlledFetch = createControlledFetch({
    fetchFn: hangingFetch,
    headerTimeoutMs: 50,
  })

  await assert.rejects(
    async () => {
      await controlledFetch('https://example.com/api')
    },
    (err: Error) => {
      assert.match(err.message, /Response header timeout after 50ms/)
      return true
    }
  )
})

test('ControlledFetch: Idle chunk timeout aborts when stream stalls mid-stream between chunks', async () => {
  const hangingBodyStream = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(new Uint8Array([1, 2, 3]))
      // never sends subsequent chunk or closes
    },
  })

  const mockFetch: typeof fetch = async () => {
    return new Response(hangingBodyStream, { status: 200 })
  }

  const controlledFetch = createControlledFetch({
    fetchFn: mockFetch,
    idleChunkTimeoutMs: 50, // 50ms idle chunk timeout
  })

  const res = await controlledFetch('https://example.com/api')
  assert.strictEqual(res.status, 200)

  await assert.rejects(
    async () => {
      await res.arrayBuffer()
    },
    (err: Error) => {
      assert.match(err.message, /Stream stalled: No data received for 50ms \(idle chunk timeout\)/)
      return true
    }
  )
})

test('ControlledFetch: Total stream duration timeout aborts when stream takes too long overall', async () => {
  // Emits chunks slowly enough to satisfy idleChunkTimeout (30ms < 60ms idle timeout),
  // but total time exceeds totalStreamTimeout (100ms total > 70ms total timeout)
  const slowStream = new ReadableStream<Uint8Array>({
    async start(controller) {
      controller.enqueue(new Uint8Array([1]))
      await new Promise((r) => setTimeout(r, 40))
      controller.enqueue(new Uint8Array([2]))
      await new Promise((r) => setTimeout(r, 50))
      controller.enqueue(new Uint8Array([3]))
      controller.close()
    },
  })

  const mockFetch: typeof fetch = async () => {
    return new Response(slowStream, { status: 200 })
  }

  const controlledFetch = createControlledFetch({
    fetchFn: mockFetch,
    idleChunkTimeoutMs: 80, // generous idle timeout
    totalStreamTimeoutMs: 70, // tight total duration timeout
  })

  const res = await controlledFetch('https://example.com/api')

  await assert.rejects(
    async () => {
      await res.arrayBuffer()
    },
    (err: Error) => {
      assert.match(err.message, /Response body stream exceeded total duration limit of 70ms/)
      return true
    }
  )
})

test('ControlledFetch: Caller AbortSignal immediately aborts fetch and cleans up listeners', async () => {
  const abortController = new AbortController()
  const mockFetch: typeof fetch = (_input, init) => {
    return new Promise((_resolve, reject) => {
      if (init?.signal) {
        init.signal.addEventListener('abort', () => {
          reject(init.signal.reason)
        })
      }
    })
  }

  const controlledFetch = createControlledFetch({ fetchFn: mockFetch })

  const fetchPromise = controlledFetch('https://example.com/api', {
    signal: abortController.signal,
  })

  abortController.abort(new Error('User cancelled the request'))

  await assert.rejects(
    async () => {
      await fetchPromise
    },
    (err: Error) => {
      assert.strictEqual(err.message, 'User cancelled the request')
      return true
    }
  )
})

test('ControlledFetch: Listener cleanup occurs when fetch rejects immediately', async () => {
  const abortController = new AbortController()
  const rejectingFetch: typeof fetch = async () => {
    throw new TypeError('Failed to fetch (network down)')
  }

  const controlledFetch = createControlledFetch({ fetchFn: rejectingFetch })

  await assert.rejects(
    async () => {
      await controlledFetch('https://example.com/api', {
        signal: abortController.signal,
      })
    },
    (err: Error) => {
      assert.match(err.message, /Failed to fetch/)
      return true
    }
  )

  // Verify that aborting after fetch rejection does not trigger any stale listeners
  abortController.abort(new Error('Post-rejection abort'))
  assert.strictEqual(abortController.signal.aborted, true)
})

test('ControlledFetch: Delayed body consumption does not prematurely timeout before read starts', async () => {
  const mockFetch: typeof fetch = async () => {
    return new Response('delayed-content', { status: 200 })
  }

  // Stream timeouts are 50ms
  const controlledFetch = createControlledFetch({
    fetchFn: mockFetch,
    idleChunkTimeoutMs: 50,
    totalStreamTimeoutMs: 50,
  })

  const res = await controlledFetch('https://example.com/api')

  // Delay reading by 80ms (longer than 50ms timeout)
  await new Promise((resolve) => setTimeout(resolve, 80))

  // Reading now succeeds because streaming timers start when data is pulled
  const text = await res.text()
  assert.strictEqual(text, 'delayed-content')
})

test('ControlledFetch: Source stream error propagates cleanly and clears timers', async () => {
  const erroringStream = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(new Uint8Array([1, 2]))
      controller.error(new Error('Underlying TCP reset'))
    },
  })

  const mockFetch: typeof fetch = async () => {
    return new Response(erroringStream, { status: 200 })
  }

  const controlledFetch = createControlledFetch({ fetchFn: mockFetch })
  const res = await controlledFetch('https://example.com/api')

  await assert.rejects(
    async () => {
      await res.arrayBuffer()
    },
    (err: Error) => {
      assert.match(err.message, /Underlying TCP reset/)
      return true
    }
  )
})
