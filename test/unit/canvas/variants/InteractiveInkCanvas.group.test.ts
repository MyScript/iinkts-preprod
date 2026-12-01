import type { TInteractiveInkCanvasOptions, TSymbol } from "@/iink"
import { DecoratorKind, DecoratorUtil, DefaultInteractiveInkCanvasConfiguration, InteractiveInkCanvas } from "@/iink"

import { buildIIStroke } from "../../helpers"

describe("InteractiveInkCanvas group", () => {
  global.fetch = jest.fn(() => Promise.resolve({ json: () => Promise.resolve({ result: {} }) })) as jest.Mock
  const options: TInteractiveInkCanvasOptions = {
    configuration: JSON.parse(JSON.stringify(DefaultInteractiveInkCanvasConfiguration)),
  }

  const buildCanvas = async (): Promise<InteractiveInkCanvas> => {
    const canvas = new InteractiveInkCanvas(document.createElement("div"), options)
    canvas.client.init = jest.fn(() => Promise.resolve())
    canvas.client.waitForIdle = jest.fn(() => Promise.resolve())
    canvas.client.addStrokes = jest.fn(() => Promise.resolve(undefined))
    canvas.client.eraseStrokes = jest.fn(() => Promise.resolve())
    canvas.client.replaceStrokes = jest.fn(() => Promise.resolve())
    canvas.renderer.drawSymbol = jest.fn()
    canvas.selector.drawSelectedGroup = jest.fn()
    canvas.selector.removeSelectedGroup = jest.fn()
    await canvas.initialize()
    return canvas
  }

  const add = (canvas: InteractiveInkCanvas, symbol: TSymbol = buildIIStroke()): TSymbol => {
    canvas.model.addSymbol(symbol)
    return symbol
  }

  const groupIdsOf = (canvas: InteractiveInkCanvas, ids: string[]): (string | undefined)[] =>
    ids.map((id) => canvas.model.getSymbol(id)?.groupId)

  describe("groupSymbols", () => {
    test("gives every symbol one new group id and returns the members", async () => {
      const canvas = await buildCanvas()
      const [a, b] = [add(canvas), add(canvas)]

      const members = await canvas.groupSymbols([a.id, b.id])

      expect(members.map((s) => s.id)).toEqual([a.id, b.id])
      const [ga, gb] = groupIdsOf(canvas, [a.id, b.id])
      expect(ga).toBeTruthy()
      expect(gb).toBe(ga)
    })

    test("does nothing for fewer than two groupable symbols: unknown ids and decorators do not count", async () => {
      const canvas = await buildCanvas()
      const a = add(canvas)
      const decorator = add(canvas, DecoratorUtil.createDecorator(DecoratorKind.Underline, {}, [a.id]))

      expect(await canvas.groupSymbols([a.id, decorator.id, "unknown"])).toEqual([])
      expect(groupIdsOf(canvas, [a.id, decorator.id])).toEqual([undefined, undefined])
    })

    test("leaves the decorators out of the group", async () => {
      const canvas = await buildCanvas()
      const [a, b] = [add(canvas), add(canvas)]
      const decorator = add(canvas, DecoratorUtil.createDecorator(DecoratorKind.Underline, {}, [a.id]))

      const members = await canvas.groupSymbols([a.id, b.id, decorator.id])

      expect(members.map((s) => s.id)).toEqual([a.id, b.id])
      expect(canvas.model.getSymbol(decorator.id)?.groupId).toBeUndefined()
    })

    test("merges the groups it touches, whole, into one new group", async () => {
      const canvas = await buildCanvas()
      const [a, b, c] = [add(canvas), add(canvas), add(canvas)]
      await canvas.groupSymbols([a.id, b.id])
      const before = canvas.model.getSymbol(a.id)?.groupId

      const members = await canvas.groupSymbols([a.id, c.id])

      expect(members.map((s) => s.id).sort()).toEqual([a.id, b.id, c.id].sort())
      const [ga, gb, gc] = groupIdsOf(canvas, [a.id, b.id, c.id])
      expect(ga).not.toBe(before)
      expect([gb, gc]).toEqual([ga, ga])
    })

    test("groups locked symbols: a group is metadata, not content", async () => {
      const canvas = await buildCanvas()
      const a = add(canvas, { ...buildIIStroke(), locked: true })
      const b = add(canvas)

      expect(await canvas.groupSymbols([a.id, b.id])).toHaveLength(2)
    })

    test("is one undo step holding the before and after records", async () => {
      const canvas = await buildCanvas()
      const [a, b] = [add(canvas), add(canvas)]
      canvas.history.push = jest.fn()

      await canvas.groupSymbols([a.id, b.id])

      expect(canvas.history.push).toHaveBeenCalledTimes(1)
      const [[{ updated }]] = (canvas.history.push as jest.Mock).mock.calls
      expect(updated.map((pair: { before: TSymbol }) => pair.before)).toEqual([a, b])
    })

    test("pushes no history when told not to", async () => {
      const canvas = await buildCanvas()
      const [a, b] = [add(canvas), add(canvas)]
      canvas.history.push = jest.fn()

      await canvas.groupSymbols([a.id, b.id], false)

      expect(canvas.history.push).not.toHaveBeenCalled()
    })

    test("sends nothing to the server", async () => {
      const canvas = await buildCanvas()
      const [a, b] = [add(canvas), add(canvas)]

      await canvas.groupSymbols([a.id, b.id])

      expect(canvas.client.replaceStrokes).not.toHaveBeenCalled()
      expect(canvas.client.addStrokes).not.toHaveBeenCalled()
    })
  })

  describe("selection", () => {
    test("select() with one member selects the whole group", async () => {
      const canvas = await buildCanvas()
      const [a, b, loose] = [add(canvas), add(canvas), add(canvas)]
      await canvas.groupSymbols([a.id, b.id])

      canvas.select([a.id])

      expect([...canvas.model.selectedIds].sort()).toEqual([a.id, b.id].sort())
      expect(canvas.model.selectedIds.has(loose.id)).toBe(false)
    })
  })

  describe("copies", () => {
    const expectOneNewGroup = (canvas: InteractiveInkCanvas, copies: TSymbol[], original?: string) => {
      const groupIds = new Set(copies.map((s) => canvas.model.getSymbol(s.id)?.groupId))
      expect(groupIds.size).toBe(1)
      expect([...groupIds][0]).toBeTruthy()
      expect([...groupIds][0]).not.toBe(original)
    }

    test("duplicate gives the copies of a group one new group of their own", async () => {
      const canvas = await buildCanvas()
      const [a, b] = [add(canvas), add(canvas)]
      const [ga] = (await canvas.groupSymbols([a.id, b.id])).map((s) => s.groupId)

      const copies = await canvas.duplicate([canvas.model.getSymbol(a.id)!, canvas.model.getSymbol(b.id)!])

      expectOneNewGroup(canvas, copies, ga)
      expect(groupIdsOf(canvas, [a.id, b.id])).toEqual([ga, ga])
    })

    test("paste gives the copies of a group one new group, again on every paste", async () => {
      const canvas = await buildCanvas()
      const [a, b] = [add(canvas), add(canvas)]
      const [ga] = (await canvas.groupSymbols([a.id, b.id])).map((s) => s.groupId)
      canvas.select([a.id])
      canvas.copy()

      await canvas.paste()
      const first = canvas.model.symbolsSelected
      await canvas.paste()
      const second = canvas.model.symbolsSelected

      expect([first.length, second.length]).toEqual([2, 2])
      expectOneNewGroup(canvas, first, ga)
      expectOneNewGroup(canvas, second, first[0].groupId)
    })
  })

  describe("ungroupSymbols", () => {
    test("dissolves every group an id is in, other members included", async () => {
      const canvas = await buildCanvas()
      const [a, b, c, loose] = [add(canvas), add(canvas), add(canvas), add(canvas)]
      await canvas.groupSymbols([a.id, b.id, c.id])

      const changed = await canvas.ungroupSymbols([b.id, loose.id])

      expect(changed.map((s) => s.id).sort()).toEqual([a.id, b.id, c.id].sort())
      expect(groupIdsOf(canvas, [a.id, b.id, c.id])).toEqual([undefined, undefined, undefined])
    })

    test("is one undo step, and none when nothing was grouped", async () => {
      const canvas = await buildCanvas()
      const [a, b] = [add(canvas), add(canvas)]
      await canvas.groupSymbols([a.id, b.id])
      canvas.history.push = jest.fn()

      await canvas.ungroupSymbols([a.id])
      await canvas.ungroupSymbols([a.id])

      expect(canvas.history.push).toHaveBeenCalledTimes(1)
    })
  })
})
