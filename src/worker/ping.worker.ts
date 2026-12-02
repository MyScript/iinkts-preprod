/**
 * @group Core
 */
export type TPingWorkerEvent = {
  pingDelay: number
}

/**
 * The whole body of the ping worker. The worker runs it from its source text, so it stays
 * self-contained: no import, no variable from this module.
 */
export function pingWorker(): void {
  let pingInterval: ReturnType<typeof setInterval> | undefined

  // A second configuration message replaces the running interval, it does not add a second one.
  self.addEventListener("message", (e: MessageEvent<TPingWorkerEvent>) => {
    clearInterval(pingInterval)
    pingInterval = setInterval(() => {
      postMessage({ type: "ping" })
    }, e.data.pingDelay)
  })
}

let pingWorkerUrl: string | undefined

/**
 * Starts a ping worker from a `Blob` URL, created once and shared by every client: an
 * integrator's CSP needs `worker-src blob:`.
 */
export function createPingWorker(): Worker {
  pingWorkerUrl ??= URL.createObjectURL(new Blob([`(${pingWorker})()`], { type: "text/javascript" }))
  return new Worker(pingWorkerUrl)
}
