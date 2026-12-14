import type {
  TDecorator,
  TEdgeLine,
  TIIHistoryChanges,
  TJIIXEdgeElement,
  TJIIXMathElement,
  TJIIXNodeElement,
  TJIIXTextElement,
  TStroke,
  TSymbol,
} from "@/iink"
import {
  DecoratorKind,
  EdgeUtil,
  getMathTypesetter,
  IIConversionManager,
  isDecorator,
  JIIXEdgeKind,
  JIIXElementType,
  JIIXNodeKind,
  MathUtil,
  OBBOps,
  setMathTypesetter,
  ShapeUtil,
  TextUtil,
} from "@/iink"

import {
  arcJIIX,
  circleJIIX,
  ellipseJIIX,
  hTextJIIX,
  lineJIIX,
  parallelogramJIIX,
  polygonJIIX,
  rectangleJIIX,
  rhombusJIIX,
  triangleJIIX,
} from "../../__dataset__/jiix.dataset"
import { asCanvas, createCanvasMock } from "../../__mocks__/createCanvasMock"
import { buildIIDecorator, buildIIStroke } from "../../helpers"

const nodeOf = (id: string, strokeIds: string[]) =>
  ({
    type: JIIXElementType.Node,
    id,
    kind: JIIXNodeKind.Rectangle,
    x: 0,
    y: 0,
    width: 20,
    height: 20,
    items: strokeIds.map((sid, i) => ({ type: "stroke", id: `i${i}`, "full-id": sid })),
  }) as unknown as TJIIXNodeElement

describe("IIConversionManager.ts", () => {
  test("should create", () => {
    const canvas = createCanvasMock()
    const manager = new IIConversionManager(asCanvas(canvas))
    expect(manager).toBeDefined()
  })

  describe("apply", () => {
    const canvas = createCanvasMock()
    canvas.selector.removeSelectedGroup = jest.fn()
    const manager = new IIConversionManager(asCanvas(canvas))
    manager.convertText = jest.fn()
    manager.convertNode = jest.fn()
    manager.convertEdge = jest.fn()
    test('should call canvas.export if no model.exports?.["application/vnd.myscript.jiix"]', async () => {
      await manager.apply()
      expect(canvas.selector.removeSelectedGroup).toHaveBeenCalledTimes(1)
      expect(canvas.export).toHaveBeenCalledTimes(1)
      expect(canvas.export).toHaveBeenCalledWith(["application/vnd.myscript.jiix"])
    })
    test("should call convertText", async () => {
      expect(manager.convertText).toHaveBeenCalledTimes(0)
      manager.model.mergeExport({ "application/vnd.myscript.jiix": hTextJIIX })
      await manager.apply()
      expect(canvas.selector.removeSelectedGroup).toHaveBeenCalledTimes(1)
      expect(manager.convertText).toHaveBeenCalledTimes(1)
    })
    test("should call convertNode", async () => {
      expect(manager.convertNode).toHaveBeenCalledTimes(0)
      manager.model.mergeExport({ "application/vnd.myscript.jiix": rectangleJIIX })
      await manager.apply()
      expect(canvas.selector.removeSelectedGroup).toHaveBeenCalledTimes(1)
      expect(manager.convertNode).toHaveBeenCalledTimes(1)
    })
    test("should load the math typesetter when it converts math", async () => {
      setMathTypesetter(undefined)
      manager.model.mergeExport({ "application/vnd.myscript.jiix": hTextJIIX })
      const mathStroke = buildIIStroke()
      mathStroke.jiixBlockType = "Math"
      await manager.apply([mathStroke])
      expect(getMathTypesetter()).toBeDefined()
      setMathTypesetter(undefined)
    })
    test("should not load the math typesetter for a conversion without math", async () => {
      setMathTypesetter(undefined)
      manager.model.mergeExport({ "application/vnd.myscript.jiix": hTextJIIX })
      await manager.apply([buildIIStroke()])
      expect(getMathTypesetter()).toBeUndefined()
    })
    test("should call convertEdge", async () => {
      expect(manager.convertEdge).toHaveBeenCalledTimes(0)
      manager.model.mergeExport({ "application/vnd.myscript.jiix": lineJIIX })
      await manager.apply()
      expect(canvas.selector.removeSelectedGroup).toHaveBeenCalledTimes(1)
      expect(manager.convertEdge).toHaveBeenCalledTimes(1)
    })
  })

  describe("convertText", () => {
    const symEl = document.createElementNS("http://www.w3.org/2000/svg", "path")
    const canvas = createCanvasMock()
    canvas.renderer.drawSymbol = jest.fn(() => symEl)
    canvas.typeset.getSpaceWidth = jest.fn(() => 10)
    canvas.model.addSymbol = jest.fn()
    canvas.model.removeSymbol = jest.fn()
    const manager = new IIConversionManager(asCanvas(canvas))

    const hTextJIIXElement = hTextJIIX.elements?.[0] as TJIIXTextElement

    test("should throw Error if jiix has no lines", async () => {
      const hTextJIIXElementClone = JSON.parse(JSON.stringify(hTextJIIXElement)) as TJIIXTextElement
      delete hTextJIIXElementClone.lines
      await expect(async () => await manager.convertText(hTextJIIXElementClone, [], false)).rejects.toThrow(
        "You need to active configuration.recognition.export.jiix.text.lines = true"
      )
    })
    test("should throw Error if jiix has no word", async () => {
      const hTextJIIXElementClone = JSON.parse(JSON.stringify(hTextJIIXElement)) as TJIIXTextElement
      delete hTextJIIXElementClone.words
      await expect(async () => await manager.convertText(hTextJIIXElementClone, [], false)).rejects.toThrow(
        "You need to active configuration.recognition.export.jiix.text.words = true"
      )
    })
    test("should throw Error if jiix has no char", async () => {
      const hTextJIIXElementClone = JSON.parse(JSON.stringify(hTextJIIXElement)) as TJIIXTextElement
      delete hTextJIIXElementClone.chars
      await expect(async () => await manager.convertText(hTextJIIXElementClone, [], false)).rejects.toThrow(
        "You need to active configuration.recognition.export.jiix.text.chars = true"
      )
    })
    test("should throw Error if jiix char has no items", async () => {
      const hTextJIIXElementClone = JSON.parse(JSON.stringify(hTextJIIXElement)) as TJIIXTextElement
      hTextJIIXElementClone.chars?.forEach((c) => delete c.items)
      await expect(async () => await manager.convertText(hTextJIIXElementClone, [], false)).rejects.toThrow(
        "You need to active configuration.recognition.export.jiix.strokes = true"
      )
    })
    test("should return converted symbol & strokes associate", async () => {
      const helloStroke = buildIIStroke()
      helloStroke.id = hTextJIIXElement.words![0].items![0]["full-id"]!
      manager.model.addSymbol(helloStroke)
      const result = manager.convertText(hTextJIIXElement, [helloStroke], false)!
      expect(result).toHaveLength(1)
      expect(result[0].strokes).toEqual([helloStroke])
      expect(TextUtil.getLabel(result[0].symbol)).toEqual("h")
    })
    test("should skip a word that only references an embedded element (e.g. inline math) instead of building a degenerate zero-bounds text symbol", async () => {
      const helloStroke = buildIIStroke()
      helloStroke.id = "stroke-hello"
      const mathStroke = buildIIStroke()
      mathStroke.id = "stroke-math"
      manager.model.addSymbol(helloStroke)
      manager.model.addSymbol(mathStroke)

      const textWithMathRef: TJIIXTextElement = {
        id: "raw-content/142",
        type: JIIXElementType.Text,
        label: "hello\n$3+1=$",
        "bounding-box": { x: 115, y: 93, width: 52, height: 54 },
        words: [
          {
            label: "hello",
            "first-char": 0,
            "last-char": 4,
            "bounding-box": { x: 119, y: 93, width: 48, height: 24 },
            items: [{ type: "stroke", id: "stroke-hello", "full-id": "stroke-hello" }],
          },
          {
            label: "\n$3+1=$",
            refs: ["raw-content/139"],
            "first-char": 5,
            "last-char": 6,
            "bounding-box": { x: 115, y: 131, width: 45, height: 17 },
            items: [{ type: "stroke", id: "stroke-math", "full-id": "stroke-math" }],
          },
        ],
        chars: [
          { label: "h", word: 0, grid: [], items: [{ type: "stroke", id: "stroke-hello", "full-id": "stroke-hello" }] },
          { label: "e", word: 0, grid: [], items: [{ type: "stroke", id: "stroke-hello", "full-id": "stroke-hello" }] },
          { label: "l", word: 0, grid: [], items: [{ type: "stroke", id: "stroke-hello", "full-id": "stroke-hello" }] },
          { label: "l", word: 0, grid: [], items: [{ type: "stroke", id: "stroke-hello", "full-id": "stroke-hello" }] },
          { label: "o", word: 0, grid: [], items: [{ type: "stroke", id: "stroke-hello", "full-id": "stroke-hello" }] },
          // Placeholder chars for the embedded math reference - no items/bounding-box of their own.
          { label: "\n", word: 1, grid: [] },
          { label: "", word: 1, grid: [] },
        ],
        lines: [
          {
            "first-char": 0,
            "last-char": 6,
            "baseline-y": 117,
            "x-height": 10,
            "bounding-box": { x: 119, y: 93, width: 48, height: 24 },
          },
        ],
      }

      const result = manager.convertText(textWithMathRef, [helloStroke, mathStroke], false)!
      expect(result).toHaveLength(1)
      expect(TextUtil.getLabel(result[0].symbol)).toEqual("hello")
    })
  })

  describe("convertNode", () => {
    const canvas = createCanvasMock()
    const manager = new IIConversionManager(asCanvas(canvas))

    const jiixNodeRect = rectangleJIIX.elements?.[0] as TJIIXNodeElement
    const jiixNodeCircle = circleJIIX.elements?.[0] as TJIIXNodeElement
    const jiixNodeEllipse = ellipseJIIX.elements?.[0] as TJIIXNodeElement
    const jiixNodeTriangle = triangleJIIX.elements?.[0] as TJIIXNodeElement
    const jiixNodeParrallelogram = parallelogramJIIX.elements?.[0] as TJIIXNodeElement
    const jiixNodeRhombus = rhombusJIIX.elements?.[0] as TJIIXNodeElement
    const jiixNodePolygon = polygonJIIX.elements?.[0] as TJIIXNodeElement

    test("should should return nothing when shape.kind unknow", async () => {
      const stroke = buildIIStroke()
      stroke.id = "stroke-95ec1ea8-3dc9-4d63-945c-eaaa1d92636711"
      manager.model.addSymbol(stroke)
      //@ts-ignore
      expect(manager.convertNode({ ...jiixNodeRect, kind: "pouet" }, [stroke])).toBeUndefined()
    })
    test("should return converted symbol & strokes associate when rectangle", async () => {
      const stroke = buildIIStroke()
      stroke.id = "stroke-95ec1ea8-3dc9-4d63-945c-eaaa1d926367"
      manager.model.addSymbol(stroke)
      const result = manager.convertNode(jiixNodeRect, [stroke])!
      expect(result.strokes).toEqual([stroke])
      expect(result.symbol.kind).toEqual("polygon")
    })
    test("should return converted symbol & strokes associate when circle", async () => {
      const stroke = buildIIStroke()
      stroke.id = "stroke-e3ab0f2b-7846-4440-9e49-97ae560813ee"
      manager.model.addSymbol(stroke)
      const result = manager.convertNode(jiixNodeCircle, [stroke])!
      expect(result.strokes).toEqual([stroke])
      expect(result.symbol.kind).toEqual("circle")
    })
    test("should return converted symbol & strokes associate when ellipse", async () => {
      const stroke = buildIIStroke()
      stroke.id = "stroke-c5f186da-33c9-41ce-8750-1909e52fbf4c"
      manager.model.addSymbol(stroke)
      const result = manager.convertNode(jiixNodeEllipse, [stroke])!
      expect(result.strokes).toEqual([stroke])
      expect(result.symbol.kind).toEqual("ellipse")
    })
    test("should return converted symbol & strokes associate when triangle", async () => {
      const stroke = buildIIStroke()
      stroke.id = "stroke-024da324-4196-41d0-8f51-16c2a21b9226"
      manager.model.addSymbol(stroke)
      const result = manager.convertNode(jiixNodeTriangle, [stroke])!
      expect(result.strokes).toEqual([stroke])
      expect(result.symbol.kind).toEqual("polygon")
    })
    test("should return converted symbol & strokes associate when parallelogram", async () => {
      const stroke = buildIIStroke()
      stroke.id = "stroke-768451fe-6737-43e7-b3a5-d7f2b3da8caa"
      manager.model.addSymbol(stroke)
      const result = manager.convertNode(jiixNodeParrallelogram, [stroke])!
      expect(result.strokes).toEqual([stroke])
      expect(result.symbol.kind).toEqual("polygon")
    })
    test("should return converted symbol & strokes associate when rhombus", async () => {
      const stroke = buildIIStroke()
      stroke.id = "stroke-1d68a985-9ca6-48dd-88b5-d385df793105"
      manager.model.addSymbol(stroke)
      const result = manager.convertNode(jiixNodeRhombus, [stroke])!
      expect(result.strokes).toEqual([stroke])
      expect(result.symbol.kind).toEqual("polygon")
    })
    test("should return converted symbol & strokes associate when polygon", async () => {
      const stroke = buildIIStroke()
      stroke.id = "stroke-fa6ee3fd-6189-4bdf-8c06-1907588f298f"
      manager.model.addSymbol(stroke)
      const result = manager.convertNode(jiixNodePolygon, [stroke])!
      expect(result.strokes).toEqual([stroke])
      expect(result.symbol.kind).toEqual("polygon")
    })
  })

  describe("convertEdge", () => {
    const symEl = document.createElementNS("http://www.w3.org/2000/svg", "path")
    const canvas = createCanvasMock()
    canvas.renderer.drawSymbol = jest.fn(() => symEl)
    const manager = new IIConversionManager(asCanvas(canvas))

    const jiixEdgeLine = lineJIIX.elements?.[0] as TJIIXEdgeElement
    const jiixEdgeArc = arcJIIX.elements?.[0] as TJIIXEdgeElement

    test("should return nothing when when edge.kind unknow", async () => {
      const stroke = buildIIStroke()
      stroke.id = "stroke-2632b9c1-697d-44e6-bba4-44c49820318211"
      manager.model.addSymbol(stroke)
      //@ts-ignore
      expect(manager.convertEdge({ ...jiixEdgeLine, kind: "pouet" }, [stroke])).toBeUndefined()
    })
    test("should return converted symbol & strokes associate when line", async () => {
      const stroke = buildIIStroke()
      stroke.id = "stroke-2632b9c1-697d-44e6-bba4-44c498203182"
      manager.model.addSymbol(stroke)
      const result = manager.convertEdge(jiixEdgeLine, [stroke])!
      expect(result.strokes).toEqual([stroke])
      expect(result.symbol.kind).toEqual("line")
    })
    test("should return converted symbol & strokes associate when arc", async () => {
      const stroke = buildIIStroke()
      stroke.id = "stroke-a3aea978-6ea3-449e-8b02-74772a8233bb"
      manager.model.addSymbol(stroke)
      const result = manager.convertEdge(jiixEdgeArc, [stroke])!
      expect(result.strokes).toEqual([stroke])
      expect(result.symbol.kind).toEqual("arc")
    })
  })

  describe("apply - two-pass anchor resolution", () => {
    // The real InteractiveInkCanvas.addSymbols() adds the symbol to the model before resolving;
    // createCanvasMock's default addSymbols stub doesn't, so mirror that side effect here to
    // exercise the same ordering guarantee #applyInternal relies on.
    function mockAddSymbolsIntoModel(canvas: ReturnType<typeof createCanvasMock>): void {
      canvas.addSymbols = jest.fn().mockImplementation((syms: TSymbol[]) => {
        syms.forEach((s) => canvas.model.addSymbol(s))
        return Promise.resolve(syms)
      })
    }

    test("convert: node converted before its connected edge in the same batch → edge gets a real anchor", async () => {
      const canvas = createCanvasMock()
      mockAddSymbolsIntoModel(canvas)
      const nodeStroke = buildIIStroke()
      const edgeStroke = buildIIStroke()
      canvas.model.addSymbol(nodeStroke)
      canvas.model.addSymbol(edgeStroke)

      const nodeEl = {
        type: JIIXElementType.Node,
        id: "node-1",
        kind: JIIXNodeKind.Rectangle,
        x: 100,
        y: 0,
        width: 20,
        height: 20,
        items: [{ type: "stroke", id: "i1", "full-id": nodeStroke.id }],
      } as unknown as TJIIXNodeElement
      const edgeEl = {
        type: JIIXElementType.Edge,
        id: "edge-1",
        kind: JIIXEdgeKind.Line,
        x1: 0,
        y1: 5,
        x2: 10,
        y2: 5,
        connected: ["node-1"],
        ports: [0],
        items: [{ type: "stroke", id: "i2", "full-id": edgeStroke.id }],
      } as unknown as TJIIXEdgeElement
      canvas.model.mergeExport({
        "application/vnd.myscript.jiix": { type: "Text", id: "root", version: "3", elements: [edgeEl, nodeEl] },
      })
      jest
        .spyOn(canvas.jiix, "getStrokesForElement")
        .mockImplementation((id: string) => (id === "node-1" ? [nodeStroke.id] : []))

      const manager = new IIConversionManager(asCanvas(canvas))
      const added = await manager.apply()

      const edgeSymbol = added.find((s) => EdgeUtil.isEdge(s)) as TEdgeLine
      const shapeSymbol = added.find((s) => ShapeUtil.isShape(s))
      expect(edgeSymbol.endAnchor?.symbolId).toBe(shapeSymbol!.id)
    })

    test("convert: edge converted alone (connected node not in this batch) → no anchor set", async () => {
      const canvas = createCanvasMock()
      mockAddSymbolsIntoModel(canvas)
      const edgeStroke = buildIIStroke()
      canvas.model.addSymbol(edgeStroke)

      const edgeEl = {
        type: JIIXElementType.Edge,
        id: "edge-1",
        kind: JIIXEdgeKind.Line,
        x1: 0,
        y1: 5,
        x2: 10,
        y2: 5,
        connected: ["node-1"],
        ports: [0],
        items: [{ type: "stroke", id: "i2", "full-id": edgeStroke.id }],
      } as unknown as TJIIXEdgeElement
      canvas.model.mergeExport({
        "application/vnd.myscript.jiix": { type: "Text", id: "root", version: "3", elements: [edgeEl] },
      })

      const manager = new IIConversionManager(asCanvas(canvas))
      const added = await manager.apply()

      const edgeSymbol = added.find((s) => EdgeUtil.isEdge(s)) as TEdgeLine
      expect(edgeSymbol.startAnchor).toBeUndefined()
      expect(edgeSymbol.endAnchor).toBeUndefined()
    })
  })

  describe("buildMath", () => {
    const canvas = createCanvasMock()
    const manager = new IIConversionManager(asCanvas(canvas))

    test("should flatten a simple fraction label without extra parentheses", () => {
      const mathElement: TJIIXMathElement = {
        id: "math-block-1",
        type: JIIXElementType.Math,
        label: "x=\\dfrac{1}{2}",
        "bounding-box": { x: 0, y: 0, width: 10, height: 5 },
      }
      const math = manager.buildMath(mathElement, [buildIIStroke()], 16)
      expect(math.elements[0].label).toBe("x=1/2")
    })

    describe("chinese characters", () => {
      const mathOf = (label: string) =>
        manager.buildMath(
          {
            id: "math-block-zh",
            type: JIIXElementType.Math,
            label,
            "bounding-box": { x: 0, y: 0, width: 10, height: 5 },
          },
          [buildIIStroke()],
          16
        )

      test("should keep a single math font element when the label has no chinese character", () => {
        const math = mathOf("x=1")
        expect(math.elements).toHaveLength(1)
        expect(math.elements[0].fontFamily).toContain("STIX")
      })

      test("should give the chinese runs the text font and the others the math font", () => {
        const math = mathOf("面积=12米")
        expect(math.elements.map((e) => [e.label, e.fontFamily === "inherit"])).toEqual([
          ["面积", true],
          ["=12", false],
          ["米", true],
        ])
        expect(math.elements.every((e) => e.position === "normal")).toBe(true)
      })

      test("should keep the whole label once the runs are joined", () => {
        expect(MathUtil.getLabel(mathOf("面积=12米"))).toBe("面积=12米")
      })

      test("should split the expression following a big operator", () => {
        const math = mathOf("\\sum^{n}_{i=1}面积")
        const normals = math.elements.filter((e) => e.position === "normal")
        expect(normals.map((e) => e.label)).toEqual(["∑", "面积"])
        expect(normals[1].fontFamily).toBe("inherit")
      })

      test("should size a big operator block with a chinese char at 1 em", () => {
        const math = mathOf("\\sum^{n}_{i=1}面积")
        expect(OBBOps.toBox(math.bounds).width).toBeCloseTo(16 * 0.6 + 2 * 16)
      })
    })
    describe("with a typesetter", () => {
      const typesetSvg = () => document.createElementNS("http://www.w3.org/2000/svg", "svg")
      afterEach(() => setMathTypesetter(undefined))

      test("keeps the LaTeX and fits the typeset box to the ink, its baseline above the box bottom", () => {
        // 2 em high, 0.5 em of it below the baseline
        setMathTypesetter(() => ({ svg: typesetSvg(), width: 3, height: 2, depth: 0.5 }))
        const mathElement: TJIIXMathElement = {
          id: "math-block-1",
          type: JIIXElementType.Math,
          label: "\\int \\limits ^{x=3}_{x=0}xdx=",
          "bounding-box": { x: 0, y: 0, width: 10, height: 5 },
        }
        const math = manager.buildMath(mathElement, [buildIIStroke()], 16)
        const inkHeight = math.bounds.height
        const fontSize = inkHeight / 2
        expect(math.latex).toBe(mathElement.label)
        expect(math.elements[0].fontSize).toBeCloseTo(fontSize)
        expect(math.point.y).toBeCloseTo(inkHeight - 0.5 * fontSize)
      })

      test("builds the unicode elements alone when the LaTeX cannot be typeset", () => {
        setMathTypesetter(() => undefined)
        const mathElement: TJIIXMathElement = {
          id: "math-block-1",
          type: JIIXElementType.Math,
          label: "\\frac{1}{",
          "bounding-box": { x: 0, y: 0, width: 10, height: 5 },
        }
        expect(manager.buildMath(mathElement, [buildIIStroke()], 16).latex).toBeUndefined()
      })
    })

    test("should split an integral with \\limits bounds into operator, bounds and rest", () => {
      const mathElement: TJIIXMathElement = {
        id: "math-block-1",
        type: JIIXElementType.Math,
        label: "\\int \\limits ^{x=3}_{x=0}xdx=",
        "bounding-box": { x: 0, y: 0, width: 10, height: 5 },
      }
      const math = manager.buildMath(mathElement, [buildIIStroke()], 16)
      expect(math.elements.map((e) => [e.label, e.position])).toEqual([
        ["∫", "normal"],
        ["x=3", "superscript"],
        ["x=0", "subscript"],
        ["xdx=", "normal"],
      ])
    })
  })
  describe("apply - locked strokes", () => {
    test("a block holding a locked stroke is not converted at all, the others are", async () => {
      const canvas = createCanvasMock()
      const locked: TSymbol = { ...buildIIStroke(), locked: true }
      const sibling = buildIIStroke()
      const free = buildIIStroke()
      ;[locked, sibling, free].forEach((s) => canvas.model.addSymbol(s))
      canvas.model.mergeExport({
        "application/vnd.myscript.jiix": {
          type: "Text",
          id: "root",
          version: "3",
          elements: [nodeOf("node-locked", [locked.id, sibling.id]), nodeOf("node-free", [free.id])],
        },
      })

      const added = await new IIConversionManager(asCanvas(canvas)).apply()

      expect(added).toHaveLength(1)
      const removedIds = (canvas.removeSymbols as jest.Mock).mock.calls.flatMap(([ids]) => ids)
      expect(removedIds).toEqual([free.id])
    })
  })
  describe("apply - grouped strokes", () => {
    test("a symbol converted from strokes of one group joins that group, from strokes of several joins none", async () => {
      const canvas = createCanvasMock()
      const [a, b] = [
        { ...buildIIStroke(), groupId: "g1" },
        { ...buildIIStroke(), groupId: "g1" },
      ]
      const [c, loose] = [{ ...buildIIStroke(), groupId: "g2" }, buildIIStroke()]
      ;[a, b, c, loose].forEach((s) => canvas.model.addSymbol(s))
      canvas.model.mergeExport({
        "application/vnd.myscript.jiix": {
          type: "Text",
          id: "root",
          version: "3",
          elements: [nodeOf("node-g1", [a.id, b.id]), nodeOf("node-mixed", [c.id, loose.id])],
        },
      })

      const added = await new IIConversionManager(asCanvas(canvas)).apply()

      expect(added.map((s) => s.groupId)).toEqual(["g1", undefined])
    })
  })
  describe("buildText - locked decorations", () => {
    const word = { label: "a", "bounding-box": { x: 0, y: 0, width: 5, height: 5 } } as unknown as Parameters<
      IIConversionManager["buildText"]
    >[0]

    test("a decorator on a locked stroke is not absorbed into the text", () => {
      const canvas = createCanvasMock()
      const locked: TSymbol = { ...buildIIStroke(), locked: true }
      const decorator = { ...buildIIDecorator(DecoratorKind.Underline), targetIds: [locked.id] }
      canvas.model.addSymbol(locked)
      canvas.model.addSymbol(decorator)

      const text = new IIConversionManager(asCanvas(canvas)).buildText(word, [], [locked as TStroke], 12)

      expect(canvas.model.getSymbol(decorator.id)).toBeDefined()
      expect(text.decorators).toHaveLength(0)
    })

    test("a locked decorator is not absorbed into the text", () => {
      const canvas = createCanvasMock()
      const stroke = buildIIStroke()
      const decorator = { ...buildIIDecorator(DecoratorKind.Underline), targetIds: [stroke.id], locked: true }
      canvas.model.addSymbol(stroke)
      canvas.model.addSymbol(decorator)

      new IIConversionManager(asCanvas(canvas)).buildText(word, [], [stroke], 12)

      expect(canvas.model.getSymbol(decorator.id)).toBeDefined()
    })
  })

  describe("apply - decorators in history", () => {
    // Stands in for the canvas' removal cleanup: a decorator losing every target is erased, one
    // losing some keeps the rest
    const removeWithCleanup = (canvas: ReturnType<typeof createCanvasMock>) => async (ids: string[]) => {
      const removed = new Set(ids)
      ids.forEach((id) => canvas.model.removeSymbol(id))
      canvas.model.symbols.filter(isDecorator).forEach((dec) => {
        const remaining = dec.targetIds.filter((id) => !removed.has(id))
        if (!remaining.length) {
          canvas.model.removeSymbol(dec.id)
        } else if (remaining.length < dec.targetIds.length) {
          const draft = canvas.model.draftSymbol(dec.id) as TDecorator
          draft.targetIds = remaining
          canvas.model.updateSymbol(draft)
        }
      })
      return []
    }

    test("undoing the conversion can restore the decorators its removal erased or shrank", async () => {
      const canvas = createCanvasMock()
      const converted = buildIIStroke()
      const kept = buildIIStroke()
      const erasedDecorator = { ...buildIIDecorator(DecoratorKind.Highlight), targetIds: [converted.id] }
      const shrunkDecorator = { ...buildIIDecorator(DecoratorKind.Surround), targetIds: [converted.id, kept.id] }
      ;[converted, kept, erasedDecorator, shrunkDecorator].forEach((s) => canvas.model.addSymbol(s))
      const shrunkBefore = canvas.model.getSymbol(shrunkDecorator.id)
      canvas.model.mergeExport({
        "application/vnd.myscript.jiix": {
          type: "Text",
          id: "root",
          version: "3",
          elements: [nodeOf("node", [converted.id])],
        },
      })
      ;(canvas.removeSymbols as jest.Mock).mockImplementation(removeWithCleanup(canvas))

      await new IIConversionManager(asCanvas(canvas)).apply()

      const changes = (canvas.history.push as jest.Mock).mock.calls[0][0] as TIIHistoryChanges
      expect(changes.erased?.map((s) => s.id)).toEqual([converted.id, erasedDecorator.id])
      expect(changes.updated).toEqual([{ before: shrunkBefore, after: canvas.model.getSymbol(shrunkDecorator.id) }])
    })
  })

  describe("decorators kept through conversion", () => {
    const word = { label: "a", "bounding-box": { x: 0, y: 0, width: 5, height: 5 } } as unknown as Parameters<
      IIConversionManager["buildText"]
    >[0]
    const mathElement = {
      type: JIIXElementType.Math,
      id: "math-1",
      label: "x+1",
      "bounding-box": { x: 0, y: 0, width: 10, height: 5 },
    } as unknown as TJIIXMathElement

    test("a math block takes the decorators of its strokes", () => {
      const canvas = createCanvasMock()
      const stroke = buildIIStroke()
      const highlight = { ...buildIIDecorator(DecoratorKind.Highlight), targetIds: [stroke.id] }
      canvas.model.addSymbol(stroke)
      canvas.model.addSymbol(highlight)

      const math = new IIConversionManager(asCanvas(canvas)).buildMath(mathElement, [stroke], 12)

      expect(math.decorators.map((d) => d.kind)).toEqual([DecoratorKind.Highlight])
    })

    test("a decorator spanning several words goes to each of them", () => {
      const canvas = createCanvasMock()
      const first = buildIIStroke()
      const second = buildIIStroke()
      const surround = { ...buildIIDecorator(DecoratorKind.Surround), targetIds: [first.id, second.id] }
      ;[first, second, surround].forEach((s) => canvas.model.addSymbol(s))
      const manager = new IIConversionManager(asCanvas(canvas))

      const texts = [manager.buildText(word, [], [first], 12), manager.buildText(word, [], [second], 12)]

      expect(texts.map((t) => t.decorators.map((d) => d.kind))).toEqual([
        [DecoratorKind.Surround],
        [DecoratorKind.Surround],
      ])
    })
  })
})
