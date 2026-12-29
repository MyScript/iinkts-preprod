import type { TInteractiveInkCanvasOptions, TStroke, TWebSocketClientMessage } from "@/iink"
import { DefaultInteractiveInkCanvasConfiguration, InteractiveInkCanvas } from "@/iink"

import { ServerWebSocketMock } from "../../__mocks__/ServerWebSocketMock"
import { buildIIStroke, delay } from "../../helpers"

const RECONNECT_DELAY = 100

/** A real client against a mock server: what counts is the content the server ends up with. */
describe("InteractiveInkCanvas content written while disconnected", () => {
  global.fetch = jest.fn(() => Promise.resolve({ json: () => Promise.resolve({ result: {} }) })) as jest.Mock
  let canvas: InteractiveInkCanvas
  let mockServer: ServerWebSocketMock
  const network = { down: false }

  const setup = async (serverSideRecovery: boolean, offlineQueueMaxSize?: number): Promise<void> => {
    const configuration = JSON.parse(JSON.stringify(DefaultInteractiveInkCanvasConfiguration))
    Object.assign(configuration.server, {
      scheme: "http",
      host: `offline-content-${serverSideRecovery}-${offlineQueueMaxSize}`,
      applicationKey: "applicationKey",
      hmacKey: "hmacKey",
      version: "4.6.0",
      serverSideRecovery,
    })
    Object.assign(configuration.server.websocket, {
      pingEnabled: false,
      reconnectDelay: RECONNECT_DELAY,
      maxReconnectAttempts: 2,
      ...(offlineQueueMaxSize && { offlineQueueMaxSize }),
    })
    canvas = new InteractiveInkCanvas(document.createElement("div"), { configuration } as TInteractiveInkCanvasOptions)
    mockServer = new ServerWebSocketMock(canvas.client.url)
    network.down = false
    mockServer.on("connection", (socket) => {
      if (network.down) {
        socket.close({ code: 1006, reason: "network down", wasClean: false })
      }
    })
    mockServer.init()
    await canvas.initialize()
  }

  afterEach(async () => {
    await canvas.destroy()
    mockServer.close()
  })

  const drop = async (): Promise<void> => {
    const [client] = mockServer.server.clients()
    client.close({ code: 1006, reason: "network drop", wasClean: false })
    await delay(10)
    expect(canvas.isOffline).toBe(true)
  }

  const reconnect = async (): Promise<void> => {
    await delay(RECONNECT_DELAY + 200)
    expect(canvas.isOffline).toBe(false)
  }

  const write = async (count: number): Promise<TStroke[]> => {
    const strokes = Array.from({ length: count }, () => buildIIStroke())
    for (const stroke of strokes) {
      await canvas.addSymbol(stroke)
    }
    return strokes
  }

  /** The strokes the server holds: an `initSession` starts from nothing, a `restoreSession` goes on */
  const serverStrokeIds = (): string[] => {
    const ids = new Set<string>()
    mockServer.messages.forEach((raw) => {
      const message = JSON.parse(raw as string) as TWebSocketClientMessage
      if (message.type === "initSession") {
        ids.clear()
      }
      ;((message.strokeIds ?? message.oldStrokeIds ?? []) as string[]).forEach((id) => ids.delete(id))
      ;((message.strokes ?? []) as { id: string }[]).forEach(({ id }) => ids.add(id))
    })
    return [...ids]
  }

  const pageStrokeIds = (): string[] => canvas.model.symbols.map(({ id }) => id)

  test.each([
    ["the client keeps the session (default)", false],
    ["the server keeps the session", true],
  ])("60 strokes should all reach the server once reconnected, when %s", async (_name, serverSideRecovery) => {
    await setup(serverSideRecovery)
    await write(1)
    await drop()

    await write(60)
    await reconnect()

    expect(pageStrokeIds()).toHaveLength(61)
    expect(serverStrokeIds()).toHaveLength(61)
    expect(serverStrokeIds().sort()).toEqual(pageStrokeIds().sort())
  })

  test("60 strokes should all reach the server with a queue large enough", async () => {
    await setup(true, 200)
    await write(1)
    await drop()

    await write(60)
    await reconnect()

    expect(serverStrokeIds().sort()).toEqual(pageStrokeIds().sort())
  })

  test("a stroke removed after 50 others were written should be removed from the server too", async () => {
    await setup(true)
    const [first] = await write(1)
    await drop()

    await write(50)
    await canvas.removeSymbol(first.id)
    await reconnect()

    expect(pageStrokeIds()).not.toContain(first.id)
    expect(serverStrokeIds()).not.toContain(first.id)
  })

  test.each([
    ["the client keeps the session (default)", false],
    ["the server keeps the session", true],
  ])(
    "changes rejected by giving up reconnecting should reach the server on a later connection, when %s",
    async (_name, serverSideRecovery) => {
      await setup(serverSideRecovery)
      const [first] = await write(1)
      await drop()
      const statuses: string[] = []
      canvas.client.event.addConnectionStatusChangedListener((status) => statuses.push(status))

      network.down = true
      await write(3)
      await canvas.removeSymbol(first.id)
      await delay(RECONNECT_DELAY * 2 + 300)
      expect(statuses).toContain("error")

      network.down = false
      await write(1)
      await reconnect()

      expect(pageStrokeIds()).toHaveLength(4)
      expect(serverStrokeIds().sort()).toEqual(pageStrokeIds().sort())
    }
  )
})
