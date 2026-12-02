// eslint-disable-next-line iink/barrel-imports -- the worker is internal: `@/iink` does not export it
import { createPingWorker, pingWorker } from "@/worker"

describe("ping.worker.ts", () => {
  beforeEach(() => {
    jest.useFakeTimers()
  })
  afterEach(() => {
    jest.useRealTimers()
  })

  test("should keep a single ping interval when it is configured twice", () => {
    const postMessageSpy = jest.spyOn(self, "postMessage").mockImplementation(() => undefined)
    pingWorker()
    self.dispatchEvent(new MessageEvent("message", { data: { pingDelay: 100 } }))
    self.dispatchEvent(new MessageEvent("message", { data: { pingDelay: 100 } }))

    jest.advanceTimersByTime(100)

    expect(postMessageSpy).toHaveBeenCalledTimes(1)
  })

  describe("createPingWorker", () => {
    const blobs: Blob[] = []
    const createObjectURL = jest.fn((blob: Blob) => {
      blobs.push(blob)
      return "blob:ping-worker"
    })
    const workerUrls: string[] = []
    class WorkerStub {
      constructor(url: string) {
        workerUrls.push(url)
      }
    }

    beforeAll(() => {
      URL.createObjectURL = createObjectURL
      Object.assign(globalThis, { Worker: WorkerStub })
    })

    test("should create the blob URL once for every worker", () => {
      createPingWorker()
      createPingWorker()

      expect(createObjectURL).toHaveBeenCalledTimes(1)
      expect(workerUrls).toEqual(["blob:ping-worker", "blob:ping-worker"])
    })

    // The worker runs this text alone, at global scope: a reference to anything of the module
    // would throw there, which `new Function` reproduces
    test("should give the worker a source that runs on its own", async () => {
      // jsdom's Blob has no `text()`
      const source = await new Promise<string>((resolve) => {
        const reader = new FileReader()
        reader.onload = () => resolve(String(reader.result))
        reader.readAsText(blobs[0])
      })
      const postMessageSpy = jest.spyOn(self, "postMessage").mockImplementation(() => undefined)

      new Function(source)()
      self.dispatchEvent(new MessageEvent("message", { data: { pingDelay: 50 } }))
      jest.advanceTimersByTime(50)

      expect(postMessageSpy).toHaveBeenCalledWith({ type: "ping" })
    })
  })
})
