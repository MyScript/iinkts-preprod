import type { TComposablePath, TStroke } from "@/iink"
import { cloneSymbol, computeOutlinePointers, StrokeOutlineCache, StrokeUtil, traceStrokeOutline } from "@/iink"

/** Records what is traced into it, so two paths can be compared command by command. */
class RecordingPath implements TComposablePath<RecordingPath> {
  ops: string[] = []
  /** How many paths were added into this one. */
  added = 0
  moveTo(x: number, y: number): void {
    this.ops.push(`M ${x} ${y}`)
  }
  lineTo(x: number, y: number): void {
    this.ops.push(`L ${x} ${y}`)
  }
  quadraticCurveTo(cpx: number, cpy: number, x: number, y: number): void {
    this.ops.push(`Q ${cpx} ${cpy} ${x} ${y}`)
  }
  arc(x: number, y: number, radius: number, startAngle: number, endAngle: number, counterclockwise?: boolean): void {
    this.ops.push(`A ${x} ${y} ${radius} ${startAngle} ${endAngle} ${counterclockwise}`)
  }
  addPath(path: RecordingPath): void {
    this.added++
    this.ops.push(...path.ops)
  }
}

/** A stroke written at a steady pace, so its width follows a real speed profile and tapers. */
function writtenStroke(count: number): TStroke {
  const stroke = StrokeUtil.createEmpty({ width: 4 }, "mouse", 0)
  for (let i = 0; i < count; i++) {
    StrokeUtil.addPointer(stroke, { x: i * 3, y: Math.sin(i / 5) * 20, p: 0.5, dt: i * 8 })
  }
  return stroke
}

function addPoint(stroke: TStroke): void {
  const i = stroke.pointers.length
  StrokeUtil.addPointer(stroke, { x: i * 3, y: Math.sin(i / 5) * 20, p: 0.5, dt: i * 8 })
}

/** The whole outline traced in one pass, the way it was before any caching. */
function fullOutline(stroke: TStroke): string[] {
  const path = new RecordingPath()
  traceStrokeOutline(
    path,
    computeOutlinePointers(stroke.pointers, stroke.pointerType, stroke.style.pen),
    stroke.style.width
  )
  return path.ops
}

function cachedOutline(cache: StrokeOutlineCache<RecordingPath>, stroke: TStroke): string[] {
  return cache.path(stroke)?.ops ?? []
}

describe("StrokeOutlineCache", () => {
  const counting = () => {
    const created = { count: 0 }
    const cache = new StrokeOutlineCache<RecordingPath>(() => {
      created.count++
      return new RecordingPath()
    })
    return { cache, created }
  }

  test.each([1, 2, 3, 4, 50])("should trace the same outline as a full pass for %i points", (count) => {
    const stroke = writtenStroke(count)
    expect(cachedOutline(counting().cache, stroke)).toEqual(fullOutline(stroke))
  })

  test("should still match a full pass after the stroke grew point by point", () => {
    const { cache } = counting()
    const stroke = writtenStroke(3)
    for (let i = 0; i < 300; i++) {
      addPoint(stroke)
      cachedOutline(cache, stroke)
    }
    expect(cachedOutline(cache, stroke)).toEqual(fullOutline(stroke))
  })

  test("should rebuild only the end of a long stroke when one point is added", () => {
    const { cache, created } = counting()
    const stroke = writtenStroke(300)
    cachedOutline(cache, stroke)
    addPoint(stroke)
    cachedOutline(cache, stroke)
    created.count = 0

    addPoint(stroke)
    cachedOutline(cache, stroke)

    // The end taper moves with the pen, so the last few segments do change — but a handful, not 300.
    expect(created.count).toBeLessThan(40)
    // And the settled curves join as one prefix, not one path each.
    expect(cache.path(stroke)!.added).toBeLessThan(40)
  })

  test("should follow a stroke that shrank, as when predicted points are dropped", () => {
    const { cache } = counting()
    const stroke = writtenStroke(120)
    const predicted = cloneSymbol(stroke)
    for (let i = 0; i < 4; i++) {
      addPoint(predicted)
    }
    cachedOutline(cache, predicted)
    expect(cachedOutline(cache, stroke)).toEqual(fullOutline(stroke))
  })

  test("should start over for another stroke", () => {
    const { cache } = counting()
    cachedOutline(cache, writtenStroke(80))
    const other = StrokeUtil.createEmpty({ width: 9 }, "mouse", 0)
    for (let i = 0; i < 40; i++) {
      StrokeUtil.addPointer(other, { x: 500 - i * 4, y: i * 2, p: 0.5, dt: i * 8 })
    }
    expect(cachedOutline(cache, other)).toEqual(fullOutline(other))
  })
})
