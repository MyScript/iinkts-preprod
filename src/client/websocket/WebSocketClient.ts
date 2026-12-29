import type { TMatrixTransform } from "@/core"
import {
  base64ToBytes,
  bytesToBase64,
  createUUID,
  DeferredPromise,
  isVersionSuperiorOrEqual,
  mergeDeep,
  overrideDeep,
  PX_TO_MM_RATIO,
  type TPartialDeep,
} from "@/core"
import type { TIIHistoryBackendChanges } from "@/history"
import { LoggerCategory, LoggerManager } from "@/logger"
import { createPingWorker } from "@/worker"

import { parseExportedJIIX, type TExport } from "../jiix/JIIX"
import type { TJIIXMathElement } from "../jiix/JIIXMath"
import { langForServer } from "../language"
import { dropCustomSkForServer } from "../recognition"
import { ClientError, mapCloseCodeToMessage, mapErrorCodeToMessage } from "../shared/ClientError"
import { ClientEvent } from "../shared/ClientEvent"
import { resolveHmac } from "../shared/HmacAuth"
import { ensureServerVersion } from "../shared/infos"
import { redactServerSecrets, serverUrl } from "../shared/ServerConfiguration"
import type { TRecognitionStroke, TWireStroke } from "../shared/StrokeSerializer"
import { supportsRelativeTimestamps, toWireStroke } from "../shared/StrokeSerializer"
import { MathSolverError } from "./MathSolverError"
import { supportsSessionPackage } from "./SessionPackage"
import type { TWebSocketClientConfiguration } from "./WebSocketClientConfiguration"
import { WebSocketClientConfiguration } from "./WebSocketClientConfiguration"
import type {
  TInteractiveInkSessionDescriptionMessage,
  TMathDiagnosticTask,
  TMathEvaluable,
  TMathSolverAction,
  TMathSolverResultMap,
  TMathVariable,
  TMathVariableDefinition,
  TMathVariableDefinitions,
  TWebSocketClientMessage,
  TWebSocketClientMessageContentChange,
  TWebSocketClientMessageContextlessGesture,
  TWebSocketClientMessageError,
  TWebSocketClientMessageExport,
  TWebSocketClientMessageGesture,
  TWebSocketClientMessageHMACChallenge,
  TWebSocketClientMessageMathSolverResult,
  TWebSocketClientMessageNewPart,
  TWebSocketClientMessagePackageChunk,
  TWebSocketClientMessagePackageInfo,
  TWebSocketClientMessagePartChange,
  TWebSocketClientMessageReceived,
  TWebSocketClientMessageReceivedMap,
} from "./WebSocketClientMessage"
import { readHistoryContext, TWebSocketClientMessageType } from "./WebSocketClientMessage"

const RECEIVED_MESSAGE_TYPES: ReadonlySet<unknown> = new Set(Object.values(TWebSocketClientMessageType))

// Checks the discriminant only: the payload is trusted to match its type, as the server's contract
const isWebSocketClientMessageReceived = (value: unknown): value is TWebSocketClientMessageReceived =>
  typeof value === "object" && value !== null && "type" in value && RECEIVED_MESSAGE_TYPES.has(value.type)

// Room left in a message around what is split over several: its type and other fields
const MESSAGE_FIELDS_BYTES = 256

const concatBytes = (chunks: Uint8Array[], length: number): Uint8Array<ArrayBuffer> => {
  const bytes = new Uint8Array(length)
  chunks.reduce((offset, chunk) => (bytes.set(chunk, offset), offset + chunk.length), 0)
  return bytes
}

// What one item adds to a message's JSON, for `chunkBySize`.
const wireStrokeSize = (stroke: TWireStroke): number => JSON.stringify(stroke).length
const strokeIdSize = (id: string): number => id.length + 2

/**
 * @group Client
 * @summary A request waiting on an answer from the server
 * @remarks `neutral` is what it settles with when a deliberate close makes the answer moot.
 */
export type TPendingRequest = {
  neutral: unknown
  resolve(answer: unknown): void
  reject(error: Error | string): void
}

// `get-variable-definitions` answers for the whole document, not a block: its requests queue under this key
const DOCUMENT_BLOCK_ID = ""

/**
 * @group Client
 * @summary One handler per message type the server sends
 */
export type TWebSocketClientMessageHandlers = {
  [K in TWebSocketClientMessageType]: (message: TWebSocketClientMessageReceivedMap[K]) => void
}

// What a math request settles with when a deliberate close makes it moot; a factory per action, so a
// request allocates only its own value and no caller shares a mutable one
const MATH_SOLVER_NEUTRAL_RESULTS: { [A in TMathSolverAction]: () => TMathSolverResultMap[A] } = {
  "available-actions": () => [],
  // "null" (not "") so callers doing `JSON.parse(await promise)` (see `getNumericalComputation`) get `null` instead of throwing
  "numerical-computation": () => "null",
  "get-diagnostic": () => "",
  "get-variables": () => [],
  "set-variable-value": () => undefined,
  // NaN, not 0 — 0 would read as a real value; NaN clearly signals "no value"
  "get-variable-value": () => NaN,
  "remove-variable-value": () => undefined,
  "as-variable-definition": () => ({ name: "", value: NaN }),
  "get-variable-definitions": () => [],
  "get-evaluables": () => [],
  evaluate: () => [],
}

/**
 * A websocket dialog has this sequence. The full list of server messages is
 * {@link TWebSocketClientMessageType}; keep this sketch in line with it.
 * --------------- Client --------------------------------------------------------------- Server ---------------
 * Handshake
 * { type: "authenticate" }                           ==================>
 *                                                    <==================       { type: "hmacChallenge" }
 * { type: "hmac" }                                   ==================>
 *                                                    <==================       { type: "authenticated" }
 * { type: "initSession" | "restoreSession" }         ==================>
 *   or, to start from a session package (importPackage):
 * { type: "importPackage", importId, size }          ==================>
 * { type: "importPackageChunk", data, lastChunk }    ==================>   (one per chunk)
 *                                                    <==================       { type: "importPackageChunkAck" }
 *                                                    <==================       { type: "sessionDescription" }
 * { type: "newContentPart" | "openContentPart" }     ==================>
 *                                                    <==================       { type: "newPart" | "partChanged" }
 * { type: "changeConfiguration" }                    ==================>
 *                                                    <==================       { type: "configurationChanged" }
 *
 * Edition (each change is answered by a contentChanged)
 * { type: "addStrokes" }                             ==================>
 * { type: "replaceStrokes" }                         ==================>
 * { type: "eraseStrokes" }                           ==================>
 * { type: "transform" }  (TRANSLATE | ROTATE | SCALE | MATRIX) =======>
 * { type: "undo" | "redo", changes }                 ==================>
 * { type: "clear" }                                  ==================>
 *                                                    <==================       { type: "contentChanged" }
 *
 * Gestures, detected in context (addStrokes with processGestures, fewer than 3 strokes)
 * { type: "addStrokes", processGestures: true }      ==================>
 *                                                    <==================       { type: "gestureDetected", gestureType: "SCRATCH", gestureStrokeId, strokeIds, … }
 *   the gesture manager applies it, then sends the result:
 * { type: "eraseStrokes" | "replaceStrokes" }        ==================>
 *                                                    <==================       { type: "contentChanged" }
 *
 * Gestures, detected without context (stroke not added to the content)
 * { type: "contextlessGesture", scaleX, scaleY, strokes } ============>
 *                                                    <==================       { type: "contextlessGesture", gestureType, strokeId }
 *
 * Requests
 * { type: "export", partId, mimeTypes }              ==================>
 *                                                    <==================       { type: "exported" }
 * { type: "exportPackage" }                          ==================>
 *                                                    <==================       { type: "packageInfo", size, chunkCount }
 *                                                    <==================       { type: "packageChunk", data, lastChunk } (one per chunk)
 * { type: "waitForIdle" }                            ==================>
 *                                                    <==================       { type: "idle" }
 * { type: "mathSolver", action, blockId }            ==================>
 *                                                    <==================       { type: "mathSolverResult" }
 * { type: "sendToSupport", metadata }                ==================>
 *                                                    <==================       { type: "ack" }
 * { type: "ping" }                                   ==================>
 *                                                    <==================       { type: "pong" }
 *
 * At any time
 *                                                    <==================       { type: "error" }
 */

/**
 * What the client needs to resume once the server has lost the session (expired), see
 * {@link WebSocketClient.setSessionRecovery}.
 * @group Client
 */
export type TSessionRecovery = {
  /** Package the new session starts from; none starts an empty session */
  package(): { data: Uint8Array; partId: string } | undefined
  /**
   * Brings the new session up to date. The changes queued while disconnected were meant for the lost
   * session and are dropped: this is called instead, before the requests waiting for the reconnection go.
   * @param imported - Whether the new session started from the package
   */
  recover(imported: boolean): Promise<void>
}

/**
 * @group Client
 */
export class WebSocketClient {
  protected logger = LoggerManager.getLogger(LoggerCategory.CLIENT)

  protected socket!: WebSocket
  /**
   * Largest message sent in one frame, in characters of its JSON. The backend closes the connection
   * (1009) on an incoming message over 500 KB; half of that leaves room to spare.
   */
  protected maxMessageBytes = 256 * 1024
  protected pingWorker?: Worker
  protected pingCount = 0
  protected sessionId?: string

  protected boundOpenCallback: () => void
  protected boundCloseCallback: (evt: CloseEvent) => void
  protected boundMessageCallback: (message: MessageEvent<string>) => void
  protected currentPartId?: string
  protected currentErrorCode?: string | number

  /**
   * Every request waiting on the server, under the key its answer is matched on (`gesture:<strokeId>`,
   * `export:<mimeType>`, `math:<action>:<blockId>`, `idle`, `support`), oldest first: the server
   * answers the requests of one key in order.
   */
  protected pendingRequests = new Map<string, TPendingRequest[]>()

  // Resolved once the queued message is actually sent (post-reconnect), not once any server ack
  // arrives — mutating calls (addStrokes, undo, etc.) never wait for a server ack; there's no
  // correlation id on "contentChanged"/"gestureDetected" to safely match one to a specific call.
  protected offlineQueue: {
    message: TWebSocketClientMessage
    deferred: DeferredPromise<void>
  }[] = []
  protected reconnectTimer?: ReturnType<typeof setTimeout>
  protected reconnectAttempts = 0
  /** Settled once the reconnect loop has reconnected and replayed the queue, or has given up. */
  protected reconnection?: DeferredPromise<void>
  // Guards against concurrent init() calls: the offline-queue reconnect loop and the legacy
  // auto-reconnect in `send()` can both observe a closed socket and call init() around the same
  // time. Without this, each would create its own `new WebSocket()`, leaving two live sockets
  // with only the last one referenced by `this.socket`.
  protected connectingPromise: Promise<void> | null = null
  // Set for the duration of a deliberate `close()` (e.g. `newSession()` switching language).
  // `send()`'s legacy auto-reconnect must wait for this instead of racing its own `init()` against
  // the one `newSession()` issues right after — starting a second socket before the first one's
  // close handshake completes has left the server never answering on either connection.
  protected closingPromise: Promise<void> | null = null
  /** Set on the first successful connection: a drop after it is recoverable, one before is not */
  protected hasConnected = false
  // Exports run one after another: the server's answer names its mime types, not the request it
  // answers, so two exports in flight could only be told apart by their order.
  protected exportQueue: Promise<unknown> = Promise.resolve()
  // Package exports run one after another too: a chunk names its export, but the request it answers
  // is only known by order
  protected packageQueue: Promise<unknown> = Promise.resolve()
  protected sessionRecovery?: TSessionRecovery
  /** Set once the server has lost the session, until the new one is brought up to date */
  protected lostSession?: { packageTried: boolean }
  /** Package the next handshake starts the session from, instead of a new or restored session */
  protected packageImport?: Uint8Array
  /** Set once the server answered exportPackage as an unknown message, though its version should know it */
  protected packageRefused = false
  /** Session package being received, chunk after chunk */
  protected packageReception?: { exportId: string; size: number; chunks: Uint8Array<ArrayBuffer>[] }
  /** Routes each message the server sends; overriding a `manage*` method changes what its entry does. */
  protected messageHandlers: TWebSocketClientMessageHandlers = {
    [TWebSocketClientMessageType.Pong]: () => (this.pingCount = 0),
    [TWebSocketClientMessageType.HMAC_Challenge]: (m) =>
      this.manageHMACChallenge(m).catch((err) => this.failInitialization(err)),
    [TWebSocketClientMessageType.Authenticated]: () => this.manageAuthenticated(),
    [TWebSocketClientMessageType.SessionDescription]: (m) => this.manageSessionDescriptionMessage(m),
    [TWebSocketClientMessageType.NewPart]: (m) => this.manageNewPartMessage(m),
    [TWebSocketClientMessageType.PartChanged]: (m) => this.managePartChangeMessage(m),
    [TWebSocketClientMessageType.ContentChanged]: (m) => this.manageContentChangedMessage(m),
    [TWebSocketClientMessageType.Exported]: (m) => this.manageExportMessage(m),
    [TWebSocketClientMessageType.GestureDetected]: (m) => this.manageGestureDetected(m),
    [TWebSocketClientMessageType.ContextlessGesture]: (m) => this.manageContextlessGesture(m),
    [TWebSocketClientMessageType.MathSolverResult]: (m) => this.manageMathSolverResult(m),
    [TWebSocketClientMessageType.Error]: (m) => this.manageErrorMessage(m),
    [TWebSocketClientMessageType.Idle]: () => this.manageWaitForIdle(),
    [TWebSocketClientMessageType.ConfigurationChanged]: () => this.manageConfigurationChanged(),
    [TWebSocketClientMessageType.Ack]: () => this.manageAck(),
    [TWebSocketClientMessageType.PackageInfo]: (m) => this.managePackageInfo(m),
    [TWebSocketClientMessageType.PackageChunk]: (m) => this.managePackageChunk(m),
    // Each chunk of an import is acknowledged; nothing waits on it, the session description ends the import
    [TWebSocketClientMessageType.ImportPackageChunkAck]: () => undefined,
  }

  configuration: WebSocketClientConfiguration
  initialized: DeferredPromise<void>
  url: string
  event: ClientEvent

  constructor(config: TPartialDeep<TWebSocketClientConfiguration>, event?: ClientEvent) {
    this.logger.info("constructor", { config: redactServerSecrets(config) })
    this.configuration = new WebSocketClientConfiguration(config)
    this.url = serverUrl(this.configuration.server, "offscreen", {
      websocket: true,
      query: { applicationKey: this.configuration.server.applicationKey },
    })

    this.event = event || new ClientEvent()
    this.initialized = new DeferredPromise<void>()
    this.boundOpenCallback = this.openCallback.bind(this)
    this.boundCloseCallback = this.closeCallback.bind(this)
    this.boundMessageCallback = this.messageCallback.bind(this)
  }

  /** Part of the session the content is written in, once the session is open */
  get partId(): string | undefined {
    return this.currentPartId
  }

  get mimeTypes(): string[] {
    return ["application/vnd.myscript.jiix"]
  }

  /**
   * Number of changes queued while disconnected, waiting to be replayed (see `server.websocket.autoReconnect`).
   */
  get offlineQueueLength(): number {
    return this.offlineQueue.length
  }

  /**
   * True while the connection is down after a first one succeeded, whether changes are queued or
   * not; false again once reconnected. `offlineQueueLength` tells how many changes wait.
   */
  get isOffline(): boolean {
    return this.hasConnected && this.socket?.readyState !== this.socket?.OPEN
  }

  protected assertInitialized(): void {
    if (!this.socket) {
      throw new Error("Client must be initialized")
    }
  }

  protected sendOnSocket(message: TWebSocketClientMessage): void {
    this.assertInitialized()
    if (this.socket.readyState !== WebSocket.OPEN) {
      throw new Error(`Can not send message: ${message.type}, connection not ready, state: ${this.socket.readyState}`)
    }
    this.socket.send(JSON.stringify(message))
  }

  protected rejectDeferredPending(error: Error | string): void {
    this.initialized.reject(error)
    this.settlePending((request) => request.reject(error))
  }

  /** Settles every request waiting on the server: none is answered now, so a later answer must not settle another one */
  protected settlePending(settle: (request: TPendingRequest) => void): void {
    this.pendingRequests.forEach((requests) => requests.forEach(settle))
    this.pendingRequests.clear()
  }

  /**
   * Registers a request under the key its answer will be matched on, after those already waiting there.
   * Called once the request is sent, not before: a request still waiting for a reconnection must not
   * be failed by the close of a reconnection attempt. The answer cannot be missed — it arrives in a
   * later `message` event, after the microtask that registers it.
   */
  protected waitForAnswer<T>(key: string, neutral: T): DeferredPromise<T> {
    const deferred = new DeferredPromise<T>()
    const requests = this.pendingRequests.get(key) ?? []
    requests.push({ neutral, resolve: deferred.resolve, reject: deferred.reject })
    this.pendingRequests.set(key, requests)
    return deferred
  }

  /** Removes the oldest request waiting on `key`, or all of them, to settle them. */
  protected takeRequests(key: string, all: boolean): TPendingRequest[] {
    const requests = this.pendingRequests.get(key) ?? []
    const taken = all ? requests.splice(0) : requests.splice(0, 1)
    if (!requests.length) {
      this.pendingRequests.delete(key)
    }
    return taken
  }

  /** Settles the oldest request waiting on `key`, or all of them, with the server's answer. */
  protected answer(key: string, answer: unknown, all = false): void {
    this.takeRequests(key, all).forEach((request) => request.resolve(answer))
  }

  /** Rejects the oldest request waiting on `key`: the server answered it with something unusable. */
  protected fail(key: string, error: Error): void {
    this.takeRequests(key, false).forEach((request) => request.reject(error))
  }

  /**
   * Settle completion-signal promises (no payload) as resolved rather than rejected — used on a
   * deliberate close (`close()`/`newSession()`), which isn't an error: the operation the caller
   * was waiting on (init, idle) is simply moot now, not failed.
   */
  protected resolveDeferredPending(): void {
    this.initialized.resolve()
    this.settlePending((request) => request.resolve(request.neutral))
  }

  protected resetAllDeferred(): void {
    this.initialized = new DeferredPromise<void>()
    this.pendingRequests.clear()
    this.packageReception = undefined
  }

  protected isDisconnected(): boolean {
    return (this.socket?.readyState ?? WebSocket.CLOSED) >= WebSocket.CLOSING
  }

  protected enqueueOfflineMessage(message: TWebSocketClientMessage, deferred: DeferredPromise<void>): void {
    const isFull = this.offlineQueue.length >= this.configuration.server.websocket.offlineQueueMaxSize
    if (isFull && !this.sessionRecovery) {
      deferred.reject(new Error("Offline queue full: unable to queue a change while disconnected"))
      return
    }
    // Not during a handshake: the server may already be restoring the session, and recovering the
    // content on top would send it twice. The change is queued past the limit then
    if (isFull && this.isDisconnected()) {
      this.recoverInsteadOfReplaying(deferred)
    } else {
      this.offlineQueue.push({ message, deferred })
      this.startReconnectLoop()
    }
    this.event.emitConnectionStatusChanged("offline")
  }

  /**
   * More changes than the queue holds: gives up the session, so that the next connection starts a
   * new one and brings the whole content back. `deferred` settles with that reconnection.
   */
  protected recoverInsteadOfReplaying(deferred: DeferredPromise<void>): void {
    this.giveUpSession()
    this.waitForReconnection().then(
      () => deferred.resolve(),
      (error: Error) => deferred.reject(error)
    )
  }

  protected startReconnectLoop(): void {
    if (this.reconnectTimer) {
      return
    }
    this.scheduleReconnectAttempt()
  }

  protected scheduleReconnectAttempt(): void {
    const { reconnectDelay, maxReconnectAttempts } = this.configuration.server.websocket
    this.reconnectTimer = setTimeout(async () => {
      this.reconnectTimer = undefined
      this.reconnectAttempts++
      try {
        await this.init()
      } catch {
        if (this.reconnectAttempts >= maxReconnectAttempts) {
          this.giveUpReconnecting()
        } else {
          this.scheduleReconnectAttempt()
        }
      }
    }, reconnectDelay)
  }

  /**
   * Runs once per successful connection, whoever triggered it. Cancels any reconnect attempt
   * still scheduled, replays the offline queue, and only then lets the requests waiting for the
   * reconnection go: one sent before the replay would read content the server does not have yet.
   */
  protected async onConnected(): Promise<void> {
    this.hasConnected = true
    this.clearReconnectLoop()
    this.reconnectAttempts = 0
    this.event.emitConnectionStatusChanged("connected")
    if (this.lostSession) {
      await this.recoverLostSession()
    }
    await this.drainOfflineQueue()
    if (!this.isDisconnected()) {
      this.reconnection?.resolve()
      this.reconnection = undefined
    }
  }

  /**
   * Tries the recovery package once it reached the server; an attempt after it failed (refused,
   * dropped) starts an empty session. One the network dropped before the handshake tries it again.
   */
  protected prepareSessionRecovery(lostSession: { packageTried: boolean }): void {
    const sessionPackage = lostSession.packageTried ? undefined : this.sessionRecovery?.package()
    this.packageImport = sessionPackage?.data
    this.currentPartId = sessionPackage?.partId
  }

  protected async recoverLostSession(): Promise<void> {
    const imported = !!this.packageImport
    this.packageImport = undefined
    this.lostSession = undefined
    // Meant for the lost session: recover() brings the new one up to date instead
    this.offlineQueue.forEach((item) => item.deferred.resolve())
    this.offlineQueue = []
    try {
      await this.sessionRecovery?.recover(imported)
    } catch (error) {
      this.event.emitError(error instanceof Error ? error : new Error(String(error)))
    }
  }

  /**
   * How to resume once the server has lost the session, after it expired: without it, the client
   * reports the loss as an error and opens an empty session.
   */
  setSessionRecovery(recovery: TSessionRecovery | undefined): void {
    this.sessionRecovery = recovery
  }

  /** Resolves once the reconnect loop has reconnected and replayed the queue; rejects if it gives up. */
  protected waitForReconnection(): Promise<void> {
    this.reconnection ??= new DeferredPromise<void>()
    const reconnected = this.reconnection.promise
    // An attempt already under way settles it; a second one would replace its socket
    if (!this.connectingPromise) {
      this.startReconnectLoop()
    }
    return reconnected
  }

  protected async drainOfflineQueue(): Promise<void> {
    while (this.offlineQueue.length > 0) {
      if (this.isDisconnected()) {
        this.startReconnectLoop()
        return
      }
      const item = this.offlineQueue[0]
      this.sendOnSocket(item.message)
      item.deferred.resolve()
      this.offlineQueue.shift()
    }
  }

  /**
   * Reconnection attempts exhausted: reject the queue and the requests waiting for the
   * reconnection, emit "error", and reset the attempt counter so the next change (or drop) gets a
   * fresh retry budget.
   */
  protected giveUpReconnecting(): void {
    this.reconnectAttempts = 0
    this.abandonReconnection(new Error("Unable to reconnect: queued changes and waiting requests were not sent"))
    this.event.emitConnectionStatusChanged("error")
  }

  /** Fails the queued changes and the requests waiting for the reconnection. */
  protected abandonReconnection(error: Error): void {
    this.clearOfflineQueue(error)
    this.reconnection?.reject(error)
    this.reconnection = undefined
  }

  protected clearOfflineQueue(error: Error): void {
    if (this.offlineQueue.length) {
      // Restored later, the session would lack these changes
      this.giveUpSession()
    }
    this.offlineQueue.forEach((item) => item.deferred.reject(error))
    this.offlineQueue = []
  }

  /**
   * The session misses changes that will not be sent: the next connection starts a new one and
   * recovers the whole content. Without a session recovery, the session stays as it is.
   */
  protected giveUpSession(): void {
    if (this.sessionRecovery && !this.lostSession) {
      this.forgetServerSession()
    }
  }

  protected clearReconnectLoop(): void {
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer)
      this.reconnectTimer = undefined
    }
  }

  protected clearSocketListener(): void {
    this.socket.removeEventListener("open", this.boundOpenCallback)
    this.socket.removeEventListener("close", this.boundCloseCallback)
    this.socket.removeEventListener("message", this.boundMessageCallback)
  }

  /**
   * A network drop (1006, also what each failed reconnection attempt reports) once connected,
   * with `autoReconnect` on: the changes are kept and replayed, so it is a state, not an error.
   * Reported as an error, it opened the canvas error modal over the ink every few seconds.
   */
  protected isRecoverableDrop(evt: CloseEvent): boolean {
    return this.hasConnected && evt.code === 1006 && this.configuration.server.websocket.autoReconnect
  }

  protected closeCallback(evt: CloseEvent): void {
    this.logger.info("closeCallback", { evt })
    let message = evt.reason
    if (!this.currentErrorCode) {
      message = mapCloseCodeToMessage(evt.code) ?? ClientError.CANT_ESTABLISH
    }

    this.clearSocketListener()
    this.answer("close", undefined, true)
    if (!this.currentErrorCode && evt.code !== 1000) {
      // Pending requests are rejected either way: a reconnection attempt's init() waits on one
      if (!this.isRecoverableDrop(evt)) {
        this.event.emitError(new Error(message))
      }
      this.rejectDeferredPending(message)
    }
    this.pingWorker?.terminate()
    this.resetAllDeferred()
    this.event.emitConnectionStatusChanged("offline")
  }

  protected openCallback(): void {
    this.sendOnSocket({
      type: "authenticate",
      "myscript-client-name": "iink-ts",
      "myscript-client-version": __IINK_VERSION__,
    })
  }

  protected async manageHMACChallenge(hmacChallengeMessage: TWebSocketClientMessageHMACChallenge): Promise<void> {
    const socket = this.socket
    const hmac = await resolveHmac(this.configuration.server, hmacChallengeMessage.hmacChallenge)
    // The HMAC may take a while: if this socket closed or was replaced meanwhile, its close event
    // already failed its attempt, and sending now would fail the next attempt instead
    if (socket !== this.socket || socket.readyState !== socket.OPEN) {
      return
    }
    this.sendOnSocket({ type: "hmac", hmac })
  }

  /** A handshake step failed: `init()` waits on `initialized`, so it must hear of it, not only the `error` listeners */
  protected failInitialization(error: unknown): void {
    const reason = error instanceof Error ? error : new Error(String(error))
    this.initialized.reject(reason)
    this.event.emitError(reason)
  }

  protected initPing(): void {
    // init() can run again without the close callback having terminated the previous worker.
    this.pingWorker?.terminate()
    this.pingWorker = createPingWorker()
    this.pingWorker.postMessage({ pingDelay: this.configuration.server.websocket.pingDelay })
    this.pingWorker.onmessage = () => {
      if (this.socket.readyState < this.socket.CLOSING) {
        if (this.pingCount < this.configuration.server.websocket.maxPingLostCount) {
          this.send({ type: "ping" })
        } else {
          this.close(1000, "MAXIMUM_PING_REACHED")
          this.pingWorker?.terminate()
        }
        this.pingCount++
      }
    }
  }

  protected manageAuthenticated(): void {
    if (!isVersionSuperiorOrEqual(this.configuration.server.version!, "3.2.0")) {
      delete this.configuration.recognition.export.jiix.text.lines
      delete this.configuration.recognition["raw-content"].classification
    }
    const { recognition, server } = this.configuration
    recognition.lang = langForServer(recognition.lang, server.version)
    this.adaptCustomSkToServer()
    if (this.packageImport) {
      if (this.lostSession) {
        this.lostSession.packageTried = true
      }
      this.sendPackageImport(this.packageImport)
      return
    }
    this.sendOnSocket({
      type: this.sessionId ? "restoreSession" : "initSession",
      iinkSessionId: this.sessionId,
      ...this.sessionStartFields(),
    })
  }

  /** `custom-sk` left out for a server older than 4.6.0, which ignores it; kept while the version is unknown */
  protected adaptCustomSkToServer(): void {
    const { recognition, server } = this.configuration
    if (server.version && dropCustomSkForServer([recognition.text?.configuration, recognition.math], server.version)) {
      this.logger.warn(
        "adaptCustomSkToServer",
        `custom-sk not sent: server ${server.version} does not support it, 4.6.0+ does`
      )
    }
  }

  /** Fields of the messages starting a session; serverSideRecovery only when off, unknown to older servers */
  protected sessionStartFields(): Record<string, unknown> {
    return {
      scaleX: PX_TO_MM_RATIO,
      scaleY: PX_TO_MM_RATIO,
      configuration: this.configuration.recognition,
      ...(this.configuration.server.serverSideRecovery === false && { serverSideRecovery: false }),
    }
  }

  /** Raw bytes per importPackageChunk: base64 turns 3 bytes into 4 characters */
  protected get packageChunkSize(): number {
    return Math.floor((this.maxMessageBytes - MESSAGE_FIELDS_BYTES) / 4) * 3
  }

  /** Starts the session from a package: importPackage, then its bytes; the server answers with a session description */
  protected sendPackageImport(sessionPackage: Uint8Array): void {
    const importId = createUUID()
    this.sendOnSocket({
      type: "importPackage",
      importId,
      size: sessionPackage.length,
      ...this.sessionStartFields(),
    })
    const chunkSize = this.packageChunkSize
    const chunkCount = Math.max(1, Math.ceil(sessionPackage.length / chunkSize))
    for (let i = 0; i < chunkCount; i++) {
      const data = bytesToBase64(sessionPackage.subarray(i * chunkSize, (i + 1) * chunkSize))
      this.sendOnSocket({ type: "importPackageChunk", importId, data, lastChunk: i === chunkCount - 1 })
    }
  }

  protected manageSessionDescriptionMessage(sessionDescriptionMessage: TInteractiveInkSessionDescriptionMessage): void {
    if (sessionDescriptionMessage.iinkSessionId) {
      this.sessionId = sessionDescriptionMessage.iinkSessionId
      this.event.emitSessionOpened(this.sessionId)
    }
    this.sendOnSocket(
      this.currentPartId
        ? { type: "openContentPart", id: this.currentPartId }
        : { type: "newContentPart", contentType: "Raw Content", mimeTypes: this.mimeTypes }
    )
  }

  protected manageNewPartMessage(newPartMessage: TWebSocketClientMessageNewPart): void {
    this.initialized.resolve()
    this.currentPartId = newPartMessage.id
  }

  protected managePartChangeMessage(partChangeMessage: TWebSocketClientMessagePartChange): void {
    this.initialized.resolve()
    this.currentPartId = partChangeMessage.partId
  }

  protected manageContentChangedMessage(contentChangeMessage: TWebSocketClientMessageContentChange): void {
    this.initialized.resolve()
    this.event.emitContentChanged(readHistoryContext(contentChangeMessage))
  }

  /**
   * Answers every mime type the export in flight waits on, the ones the server left out too: a part
   * that has no such content (LaTeX for a Raw Content part) answers without it, and an unanswered
   * mime type would hold the export queue, so every later export, for the rest of the session.
   * The queue keeps a single export in flight, so all the pending `export:` requests are its own.
   */
  protected manageExportMessage(exportMessage: TWebSocketClientMessageExport): void {
    const exports = parseExportedJIIX(exportMessage.exports ?? {})
    ;[...this.pendingRequests.keys()]
      .filter((key) => key.startsWith("export:"))
      .forEach((key) => this.answer(key, exports))
    this.event.emitExported(exports)
  }

  protected manageWaitForIdle(): void {
    // Every caller waiting for idle is answered by the same idle
    this.answer("idle", undefined, true)
    this.event.emitIdle(true)
  }

  protected manageConfigurationChanged(): void {
    // Every caller waiting for idle is answered by the same idle
    this.answer("configurationChanged", undefined, true)
  }

  protected manageErrorMessage(errorMessage: TWebSocketClientMessageError): void {
    this.currentErrorCode = errorMessage.data?.code || errorMessage.code
    let message = errorMessage.data?.message || errorMessage.message || ClientError.UNKNOWN

    if (this.currentErrorCode === "no.activity") {
      this.rejectDeferredPending(message)
      this.event.emitConnectionClose({ code: 1000, message: ClientError.NO_ACTIVITY })
    } else {
      // Read before the pending requests are rejected: an awaited package answered as an unknown
      // message means the server does not have the feature, whatever its version says. Its own
      // message ("Json mapping error") explains nothing: say what is missing, and do not ask again
      const refusesPackage = this.currentErrorCode === "api.mapping.error" && this.pendingRequests.has("package")
      this.packageRefused ||= refusesPackage
      message = refusesPackage
        ? ClientError.SESSION_PACKAGE_UNSUPPORTED
        : (mapErrorCodeToMessage(this.currentErrorCode) ?? message)
      this.rejectDeferredPending(message)
      // A refused package is reported by importPackage rejecting, a lost session by the recovery:
      // their callers recover from them
      const recovered = this.currentErrorCode === "restore.session.not.found" && !!this.sessionRecovery
      if (!this.packageImport && !recovered) {
        this.event.emitError(new Error(message))
      }
    }
  }

  protected managePackageInfo(infoMessage: TWebSocketClientMessagePackageInfo): void {
    this.packageReception = { exportId: infoMessage.exportId, size: infoMessage.size, chunks: [] }
  }

  protected managePackageChunk(chunkMessage: TWebSocketClientMessagePackageChunk): void {
    const reception = this.packageReception
    if (reception?.exportId !== chunkMessage.exportId) {
      this.logger.warn("managePackageChunk", `Chunk of an unannounced package: ${chunkMessage.exportId}`)
      return
    }
    reception.chunks.push(base64ToBytes(chunkMessage.data))
    if (!chunkMessage.lastChunk) {
      return
    }
    this.packageReception = undefined
    const received = reception.chunks.reduce((total, chunk) => total + chunk.length, 0)
    if (received !== reception.size) {
      this.fail("package", new Error(`Session package: received ${received} bytes, expected ${reception.size}`))
      return
    }
    this.answer("package", concatBytes(reception.chunks, received))
  }

  protected manageAck(): void {
    this.answer("support", undefined)
  }

  protected manageGestureDetected(gestureMessage: TWebSocketClientMessageGesture): void {
    this.event.emitGestureDetected(gestureMessage)
  }

  protected manageContextlessGesture(gestureMessage: TWebSocketClientMessageContextlessGesture): void {
    this.answer(`gesture:${gestureMessage.strokeId}`, gestureMessage)
  }

  protected manageMathSolverResult(mathSolverMessage: TWebSocketClientMessageMathSolverResult): void {
    const blockId =
      mathSolverMessage.action === "get-variable-definitions" ? DOCUMENT_BLOCK_ID : mathSolverMessage.blockId
    if (typeof blockId !== "string") {
      this.logger.warn(
        "manageMathSolverResult",
        "Received math solver result without blockId, unable to resolve corresponding promise",
        mathSolverMessage
      )
      return
    }
    const key = `math:${mathSolverMessage.action}:${blockId}`
    if (mathSolverMessage.error) {
      const requestBlockId = blockId === DOCUMENT_BLOCK_ID ? undefined : blockId
      this.fail(key, new MathSolverError(mathSolverMessage.action, requestBlockId, mathSolverMessage.error))
      return
    }
    this.answer(key, mathSolverMessage.result)
  }

  protected async requestMathSolver<A extends TMathSolverAction>(
    action: A,
    blockId: string | undefined,
    parameters: Record<string, unknown> = {}
  ): Promise<TMathSolverResultMap[A]> {
    // blockId undefined is dropped by JSON.stringify, as get-variable-definitions expects
    await this.send({ type: "mathSolver", action, blockId, ...parameters })
    const key = `math:${action}:${blockId ?? DOCUMENT_BLOCK_ID}`
    return this.waitForAnswer(key, MATH_SOLVER_NEUTRAL_RESULTS[action]()).promise
  }

  protected messageCallback(message: MessageEvent<string>): void {
    this.currentErrorCode = undefined
    let websocketMessage: unknown
    try {
      websocketMessage = JSON.parse(message.data)
    } catch {
      // The payload is not JSON at all: the payload itself is the useful diagnostic.
      this.event.emitError(new Error(message.data))
      return
    }
    if (!isWebSocketClientMessageReceived(websocketMessage)) {
      this.logger.warn("messageCallback", `Message type unknown: "${message.data}".`)
      return
    }
    try {
      this.dispatchMessage(websocketMessage.type, websocketMessage)
    } catch (error) {
      // A handler threw. Reporting the payload here, as this used to, hid every
      // message-handling bug in the client behind an error that only said what the server sent.
      this.event.emitError(error instanceof Error ? error : new Error(String(error)))
    }
  }

  protected dispatchMessage<K extends TWebSocketClientMessageType>(
    type: K,
    message: TWebSocketClientMessageReceivedMap[K]
  ): void {
    this.messageHandlers[type](message)
  }

  /**
   * Closes the session and opens an empty one with `config` merged into the configuration.
   * @throws If it fails to open: the previous configuration is back then, and the next change
   * reconnects with it and brings the content back (see {@link setSessionRecovery})
   */
  async newSession(config: TPartialDeep<TWebSocketClientConfiguration>): Promise<void> {
    await this.close(1000, "new-session")
    const previous = this.configuration
    this.mergeConfiguration(config)
    this.sessionId = undefined
    this.currentPartId = undefined
    // The caller fills this session: recovering a lost one as well would send the content twice
    this.lostSession = undefined
    try {
      await this.init()
    } catch (error) {
      this.configuration = previous
      this.forgetServerSession()
      // Refused without being closed, it would take the next changes for an open session
      if (!this.isDisconnected()) {
        this.socket.close(1000, "new-session-failed")
      }
      throw error
    }
  }

  /** @throws If the server refuses `config`: the previous configuration is back then */
  async changeConfiguration(config: TPartialDeep<TWebSocketClientConfiguration>): Promise<void> {
    const previous = this.configuration
    this.mergeConfiguration(config)
    this.adaptCustomSkToServer()
    try {
      await this.send({ type: "changeConfiguration", configuration: this.configuration.recognition })
      await this.waitForAnswer<void>("configurationChanged", undefined).promise
    } catch (error) {
      this.configuration = previous
      throw error
    }
  }

  protected mergeConfiguration(config: TPartialDeep<TWebSocketClientConfiguration>): void {
    // overrideDeep, not a second mergeDeep source: mergeDeep appends arrays, which would repeat every one on each new session
    this.configuration = overrideDeep(mergeDeep<WebSocketClientConfiguration>({}, this.configuration), config)
  }

  async init(): Promise<void> {
    if (this.connectingPromise) {
      return this.connectingPromise
    }
    this.connectingPromise = this.connect()
      .then(() => this.onConnected())
      .finally(() => {
        this.connectingPromise = null
      })
    return this.connectingPromise
  }

  /** The server session is gone: the next one starts from the recovery package if any, else empty */
  protected forgetServerSession(): void {
    this.sessionId = undefined
    this.currentPartId = undefined
    if (this.sessionRecovery) {
      this.lostSession = { packageTried: false }
    }
  }

  protected async connect(): Promise<void> {
    this.event.emitStartInitialization()
    if (this.currentErrorCode === "restore.session.not.found") {
      this.currentErrorCode = undefined
      this.forgetServerSession()
    } else if (this.sessionId && this.configuration.server.serverSideRecovery === false) {
      // The server did not save it: never restoreSession, resume from the local snapshot instead
      this.forgetServerSession()
      if (!this.sessionRecovery) {
        this.event.emitError(new Error(ClientError.NO_SESSION_FOUND))
      }
    }
    if (this.lostSession) {
      this.prepareSessionRecovery(this.lostSession)
    }
    await ensureServerVersion(this.configuration)
    // A fresh handshake per attempt: a late failure of a previous one must not have rejected it
    this.initialized = new DeferredPromise<void>()
    // An attempt whose handshake failed without a close event leaves its socket open and listening
    if (this.socket) {
      this.clearSocketListener()
      if (this.socket.readyState < this.socket.CLOSING) {
        this.socket.close()
      }
    }
    this.socket = new WebSocket(this.url)
    this.socket.addEventListener("open", this.boundOpenCallback)
    this.socket.addEventListener("close", this.boundCloseCallback)
    this.socket.addEventListener("message", this.boundMessageCallback)
    await this.initialized.promise
    if (this.configuration.server.websocket.pingEnabled) {
      this.pingCount = 0
      this.initPing()
    }
    this.event.emitEndInitialization()
  }

  async send(message: TWebSocketClientMessage): Promise<void> {
    this.assertInitialized()

    switch (this.socket.readyState) {
      case this.socket.CONNECTING:
      case this.socket.OPEN:
        await this.initialized.promise
        // Reconnected but the queue not replayed yet: going now would answer from stale content
        if (this.offlineQueue.length > 0) {
          await this.waitForReconnection()
        }
        this.sendOnSocket(message)
        return
      case this.socket.CLOSING:
      case this.socket.CLOSED:
        if (this.closingPromise) {
          // A deliberate `close()` (e.g. `newSession()`) is already tearing down the socket —
          // wait for it instead of racing our own `init()` against the one it issues right after.
          // The message is not replayed: it was built for the session being closed (its partId,
          // its blockIds), and close() has already settled everything that waited on an answer.
          await this.closingPromise
          return
        }
        if (!this.configuration.server.websocket.autoReconnect) {
          throw new Error("Unable to send message. Connection closed and automatic reconnection disabled")
        }
        await this.waitForReconnection()
        this.sendOnSocket(message)
    }
  }

  // Read per stroke, not once: the server version is only known after the first connection
  protected toWire = (stroke: TRecognitionStroke): TWireStroke =>
    toWireStroke(stroke, { relativeTimestamps: supportsRelativeTimestamps(this.configuration.server.version) })

  protected buildAddStrokesMessage(strokes: TWireStroke[], processGestures = true): TWebSocketClientMessage {
    return { type: "addStrokes", processGestures, strokes }
  }

  /**
   * @remarks Resolves once the message is sent, not once the server acks it — gesture detection
   * results (if any) arrive asynchronously via `event.addGestureDetectedListener`, not this promise.
   */
  async addStrokes(strokes: TRecognitionStroke[], processGestures = true): Promise<void> {
    if (strokes.length === 0) {
      return
    }
    const _processGestures = processGestures && strokes.length < 3
    // Converted once: measuring the groups and sending them read the same wire strokes
    const groups = this.chunkBySize(strokes.map(this.toWire), wireStrokeSize, 1000)
    await Promise.all(groups.map((part) => this.sendChange(this.buildAddStrokesMessage(part, _processGestures))))
  }

  /**
   * Sends a change to the content. While disconnected it is queued and replayed in order once
   * reconnected, rather than lost: the server must end up with every change the canvas made.
   */
  protected sendChange(message: TWebSocketClientMessage): Promise<void> {
    // Queued while disconnected, and also while the queue still waits to be replayed: a change
    // made during the reconnection must not overtake the ones made before it
    if (this.configuration.server.websocket.autoReconnect && (this.isDisconnected() || this.offlineQueue.length > 0)) {
      const deferred = new DeferredPromise<void>()
      this.enqueueOfflineMessage(message, deferred)
      return deferred.promise
    }
    return this.send(message)
  }

  /**
   * Groups `items` so that each group, once sent, stays under `maxMessageBytes`, with at most
   * `maxCount` items. Order is kept; an item larger than the budget goes alone.
   */
  protected chunkBySize<T>(items: T[], sizeOf: (item: T) => number, maxCount = Infinity): T[][] {
    const budget = this.maxMessageBytes - MESSAGE_FIELDS_BYTES
    const chunks: T[][] = []
    let current: T[] = []
    let currentBytes = 0
    for (const item of items) {
      const bytes = sizeOf(item) + 1
      if (current.length && (current.length === maxCount || currentBytes + bytes > budget)) {
        chunks.push(current)
        current = []
        currentBytes = 0
      }
      current.push(item)
      currentBytes += bytes
    }
    if (current.length) {
      chunks.push(current)
    }
    return chunks
  }

  /** Sends `build`'s message once per group of `strokeIds` that fits in a frame; nothing for no id. */
  protected async sendPerStrokeIds(
    strokeIds: string[],
    build: (strokeIds: string[]) => TWebSocketClientMessage
  ): Promise<void> {
    await Promise.all(this.chunkBySize(strokeIds, strokeIdSize).map((ids) => this.sendChange(build(ids))))
  }

  async getAvailableActions(blockId: string): Promise<string[]> {
    return this.requestMathSolver("available-actions", blockId)
  }

  async getNumericalComputation(blockId: string): Promise<TJIIXMathElement> {
    return JSON.parse(await this.requestMathSolver("numerical-computation", blockId)) as TJIIXMathElement
  }

  async getDiagnostic(blockId: string, task: TMathDiagnosticTask): Promise<string> {
    return this.requestMathSolver("get-diagnostic", blockId, { task })
  }

  async getVariables(blockId: string): Promise<TMathVariable[]> {
    return this.requestMathSolver("get-variables", blockId)
  }

  async getVariableValue(blockId: string, variableName: string): Promise<number> {
    return this.requestMathSolver("get-variable-value", blockId, { variableName })
  }

  async setVariableValue(blockId: string, variableName: string, variableValue: number): Promise<void> {
    await this.requestMathSolver("set-variable-value", blockId, { variableName, variableValue })
  }

  async removeVariableValue(blockId: string, variableName: string): Promise<void> {
    await this.requestMathSolver("remove-variable-value", blockId, { variableName })
  }

  async asVariableDefinition(blockId: string): Promise<TMathVariableDefinition> {
    return this.requestMathSolver("as-variable-definition", blockId)
  }

  async getVariableDefinitions(): Promise<TMathVariableDefinitions[]> {
    return this.requestMathSolver("get-variable-definitions", undefined)
  }

  async getEvaluables(blockId: string): Promise<TMathEvaluable[]> {
    return this.requestMathSolver("get-evaluables", blockId)
  }

  async evaluate(
    blockId: string,
    evaluation: {
      inputVariableName: string
      outputVariableName: string
      from: number
      to: number
      pointCount: number
    }
  ): Promise<Record<string, number>[][]> {
    const result = await this.requestMathSolver("evaluate", blockId, { evaluation })
    // The server returns one flat [x1, y1, x2, y2, ...] array per curve, even for a constant function
    const xKey = evaluation.inputVariableName || "x"
    const yKey = evaluation.outputVariableName || "?"
    return result.map((flat) => {
      const points: Record<string, number>[] = []
      for (let i = 0; i + 1 < flat.length; i += 2) {
        points.push({ [xKey]: flat[i], [yKey]: flat[i + 1] })
      }
      return points
    })
  }

  protected buildReplaceStrokesMessage(oldStrokeIds: string[], newStrokes: TWireStroke[]): TWebSocketClientMessage {
    return { type: "replaceStrokes", oldStrokeIds, newStrokes }
  }

  async replaceStrokes(oldStrokeIds: string[], newStrokes: TRecognitionStroke[]): Promise<void> {
    if (oldStrokeIds.length === 0) {
      return
    }
    // The first group goes with the replacement, the others as plain additions: same content, and
    // no frame over the budget.
    const [first = [], ...rest] = this.chunkBySize(newStrokes.map(this.toWire), wireStrokeSize, 1000)
    await Promise.all([
      this.sendChange(this.buildReplaceStrokesMessage(oldStrokeIds, first)),
      ...rest.map((strokes) => this.sendChange(this.buildAddStrokesMessage(strokes, false))),
    ])
  }

  protected buildTransformTranslateMessage(strokeIds: string[], tx: number, ty: number): TWebSocketClientMessage {
    return { type: "transform", transformationType: "TRANSLATE", strokeIds, tx, ty }
  }

  async transformTranslate(strokeIds: string[], tx: number, ty: number): Promise<void> {
    await this.sendPerStrokeIds(strokeIds, (ids) => this.buildTransformTranslateMessage(ids, tx, ty))
  }

  protected buildTransformRotateMessage(strokeIds: string[], angle: number, x0 = 0, y0 = 0): TWebSocketClientMessage {
    return { type: "transform", transformationType: "ROTATE", strokeIds, angle, x0, y0 }
  }

  async transformRotate(strokeIds: string[], angle: number, x0 = 0, y0 = 0): Promise<void> {
    await this.sendPerStrokeIds(strokeIds, (ids) => this.buildTransformRotateMessage(ids, angle, x0, y0))
  }

  protected buildTransformScaleMessage(
    strokeIds: string[],
    scaleX: number,
    scaleY: number,
    x0 = 0,
    y0 = 0
  ): TWebSocketClientMessage {
    return { type: "transform", transformationType: "SCALE", strokeIds, scaleX, scaleY, x0, y0 }
  }

  async transformScale(strokeIds: string[], scaleX: number, scaleY: number, x0 = 0, y0 = 0): Promise<void> {
    await this.sendPerStrokeIds(strokeIds, (ids) => this.buildTransformScaleMessage(ids, scaleX, scaleY, x0, y0))
  }

  protected buildTransformMatrixMessage(strokeIds: string[], matrix: TMatrixTransform): TWebSocketClientMessage {
    return { type: "transform", transformationType: "MATRIX", strokeIds, ...matrix }
  }

  async transformMatrix(strokeIds: string[], matrix: TMatrixTransform): Promise<void> {
    await this.sendPerStrokeIds(strokeIds, (ids) => this.buildTransformMatrixMessage(ids, matrix))
  }

  protected buildEraseStrokesMessage(strokeIds: string[]): TWebSocketClientMessage {
    return { type: "eraseStrokes", strokeIds }
  }

  async eraseStrokes(strokeIds: string[]): Promise<void> {
    await this.sendPerStrokeIds(strokeIds, (ids) => this.buildEraseStrokesMessage(ids))
  }

  async recognizeGesture(stroke: TRecognitionStroke): Promise<TWebSocketClientMessageContextlessGesture | undefined> {
    if (!stroke) {
      return
    }
    await this.send({
      type: "contextlessGesture",
      scaleX: PX_TO_MM_RATIO,
      scaleY: PX_TO_MM_RATIO,
      stroke: this.toWire(stroke),
    })
    return this.waitForAnswer<TWebSocketClientMessageContextlessGesture>(`gesture:${stroke.id}`, {
      type: TWebSocketClientMessageType.ContextlessGesture,
      strokeId: stroke.id,
      gestureType: "none",
    }).promise
  }

  async waitForIdle(): Promise<void> {
    await this.send({ type: "waitForIdle" })
    return this.waitForAnswer<void>("idle", undefined).promise
  }

  // Not split by `maxMessageBytes`: an undo or redo is one step of the server's history, and
  // spreading it over several messages would record several.
  protected buildUndoRedoChanges(changes: TIIHistoryBackendChanges): TWebSocketClientMessage[] {
    const changesMessages: TWebSocketClientMessage[] = []
    if (changes.added?.length) {
      changesMessages.push(this.buildAddStrokesMessage(changes.added.map(this.toWire), false))
    }
    if (changes.erased?.length) {
      changesMessages.push(this.buildEraseStrokesMessage(changes.erased.map((s) => s.id)))
    }
    if (changes.replaced?.newStrokes.length) {
      const oldIds = changes.replaced.oldStrokes.map((s) => s.id)
      changesMessages.push(this.buildReplaceStrokesMessage(oldIds, changes.replaced.newStrokes.map(this.toWire)))
    }
    return changesMessages
  }

  /** Sends one step of the server's history; nothing when it changes nothing. */
  protected async sendHistoryStep(type: "undo" | "redo", actions: TIIHistoryBackendChanges): Promise<void> {
    const changes = this.buildUndoRedoChanges(actions)
    if (changes.length) {
      await this.sendChange({ type, changes })
    }
  }

  async undo(actions: TIIHistoryBackendChanges): Promise<void> {
    await this.sendHistoryStep("undo", actions)
  }

  async redo(actions: TIIHistoryBackendChanges): Promise<void> {
    await this.sendHistoryStep("redo", actions)
  }

  /**
   * The whole session as a `.iink` package, to start a new session from later with {@link importPackage}.
   * The server waits for the recognition to be idle before taking it.
   * @returns `undefined` when the session is closed deliberately before the package arrives
   * @throws when the server is older than 4.6.0
   */
  /**
   * Whether the server exports and imports the session package: from 4.6.0, unless it already
   * answered exportPackage as an unknown message (a server announcing 4.6.0 before the feature)
   */
  get sessionPackageSupported(): boolean {
    return supportsSessionPackage(this.configuration.server.version) && !this.packageRefused
  }

  async exportPackage(): Promise<Uint8Array<ArrayBuffer> | undefined> {
    const version = this.configuration.server.version
    if (!this.sessionPackageSupported) {
      throw new Error(`Server ${version} can not export the session package`)
    }
    const run = this.packageQueue.then(() => this.requestPackage())
    this.packageQueue = run.catch(() => undefined)
    return run
  }

  /**
   * Replaces the session with one started from a package of {@link exportPackage}, on a new connection.
   * Stroke ids are kept. Once it resolves, a reconnection restores the imported session.
   * @param partId - Part the package was exported from, opened once imported
   * @throws when the server is older than 4.6.0 or refuses the package; the next connection then starts a new session
   */
  async importPackage(sessionPackage: Uint8Array, partId: string): Promise<void> {
    const version = await ensureServerVersion(this.configuration)
    if (!supportsSessionPackage(version)) {
      throw new Error(`Server ${version} can not import the session package`)
    }
    if (this.socket) {
      await this.close(1000, "import-package")
    }
    this.sessionId = undefined
    this.currentPartId = partId
    // This package replaces the lost session's content, if any: nothing to recover
    this.lostSession = undefined
    this.packageImport = sessionPackage
    try {
      await this.init()
    } catch (error) {
      this.currentPartId = undefined
      throw error
    } finally {
      this.packageImport = undefined
    }
  }

  protected async requestPackage(): Promise<Uint8Array<ArrayBuffer> | undefined> {
    await this.send({ type: "exportPackage" })
    return this.waitForAnswer<Uint8Array<ArrayBuffer> | undefined>("package", undefined).promise
  }

  async export(requestedMimeTypes?: string[]): Promise<TExport> {
    const run = this.exportQueue.then(() => this.sendExport(requestedMimeTypes))
    this.exportQueue = run.catch(() => undefined)
    return run
  }

  protected async sendExport(requestedMimeTypes?: string[]): Promise<TExport> {
    const mimeTypes: string[] = requestedMimeTypes || this.mimeTypes.slice()
    const none: TExport = {}
    // send() drops a message asked during a deliberate close: no answer would come, as for an export close() settled
    if (this.closingPromise) {
      await this.closingPromise
      return none
    }
    await this.send({ type: "export", partId: this.currentPartId, mimeTypes })
    const deferreds = mimeTypes.map((mt) => this.waitForAnswer(`export:${mt}`, none))
    const exports = await Promise.all(deferreds.map((deferred) => deferred.promise))
    return Object.assign({}, ...exports)
  }

  async clear(): Promise<void> {
    await this.sendChange({ type: "clear" })
  }

  async sendToSupport(data: Record<string, unknown>): Promise<void> {
    await this.send({ type: "sendToSupport", metadata: { ...data } })
    return this.waitForAnswer<void>("support", undefined).promise
  }

  async close(code: number, reason: string): Promise<void> {
    this.clearReconnectLoop()
    this.abandonReconnection(new Error(`Client closed (${reason}): queued changes and waiting requests were not sent`))
    this.resolveDeferredPending()
    this.resetAllDeferred()
    // Answered by the socket's close event; an error message arriving meanwhile ends the wait too
    const closed = this.waitForAnswer<void>("close", undefined)
    const doClose = async (): Promise<void> => {
      if (this.socket.readyState < WebSocket.CLOSING) {
        this.socket.close(code, reason)
      } else {
        this.answer("close", undefined, true)
      }
      await closed.promise.catch(() => undefined)
    }
    this.closingPromise = doClose().finally(() => {
      this.closingPromise = null
    })
    await this.closingPromise
  }

  async destroy(): Promise<void> {
    if (this.socket) {
      await this.close(1000, "Client destroyed")
    }
  }
}
