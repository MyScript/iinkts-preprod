import { describe, expect, test } from "@jest/globals"

import { computeWritingMetrics, StrokeUtil, type TPointer, type TStroke } from "@/iink"

function stroke(id: string, creationTime: number, pointers: TPointer[]): TStroke {
  return StrokeUtil.createFromPartial({ id, creationTime, pointers })
}

function p(x: number, y: number, dt: number): TPointer {
  return { x, y, dt, p: 1 }
}

describe("computeWritingMetrics", () => {
  test("measures length, duration and speed of a single stroke", () => {
    // 3-4-5 triangles: two segments of 5px, the first in 10ms, the second in 40ms
    const metrics = computeWritingMetrics([stroke("s1", 1000, [p(0, 0, 0), p(3, 4, 10), p(6, 8, 50)])])

    expect(metrics.strokes).toEqual([
      { id: "s1", startTime: 1000, duration: 50, length: 10, averageSpeed: 200, maxSpeed: 500 },
    ])
  })

  test("lists strokes in the order they were written, not the order they are stored", () => {
    const second = stroke("second", 2000, [p(0, 0, 0), p(10, 0, 10)])
    const first = stroke("first", 1000, [p(0, 0, 0), p(10, 0, 10)])

    const metrics = computeWritingMetrics([second, first])

    expect(metrics.strokes.map((s) => s.id)).toEqual(["first", "second"])
  })

  test("reports a pause when the gap between two strokes reaches the threshold", () => {
    // s1 ends at 1100; s2 starts 100ms later (no pause), s3 starts 600ms after s2 ends at 1300
    const metrics = computeWritingMetrics([
      stroke("s1", 1000, [p(0, 0, 0), p(10, 0, 100)]),
      stroke("s2", 1200, [p(0, 0, 0), p(10, 0, 100)]),
      stroke("s3", 1900, [p(0, 0, 0), p(10, 0, 100)]),
    ])

    expect(metrics.pauses).toEqual([{ afterStrokeId: "s2", beforeStrokeId: "s3", duration: 600 }])
  })

  test("sums the whole writing, speed counting only the time the pen was moving", () => {
    // 10px in 100ms, a 400ms pause, then 30px in 100ms
    const metrics = computeWritingMetrics([
      stroke("s1", 1000, [p(0, 0, 0), p(10, 0, 100)]),
      stroke("s2", 1500, [p(0, 0, 0), p(30, 0, 100)]),
    ])

    expect(metrics).toMatchObject({ duration: 600, writingTime: 200, length: 40, averageSpeed: 200, maxSpeed: 300 })
  })

  test("returns zeros for an empty selection", () => {
    expect(computeWritingMetrics([])).toEqual({
      strokes: [],
      pauses: [],
      duration: 0,
      writingTime: 0,
      length: 0,
      averageSpeed: 0,
      maxSpeed: 0,
    })
  })

  test("gives a single-point stroke zero length and zero speed", () => {
    const metrics = computeWritingMetrics([stroke("dot", 1000, [p(5, 5, 0)])])

    expect(metrics.strokes).toEqual([
      { id: "dot", startTime: 1000, duration: 0, length: 0, averageSpeed: 0, maxSpeed: 0 },
    ])
  })

  test("reads the timing of a stroke saved with absolute `t` pointers", () => {
    const legacy = StrokeUtil.createFromPartial({
      id: "legacy",
      pointers: [
        { x: 0, y: 0, t: 5000, p: 1 },
        { x: 10, y: 0, t: 5100, p: 1 },
      ],
    })

    expect(computeWritingMetrics([legacy]).strokes[0]).toMatchObject({ startTime: 5000, duration: 100 })
  })

  test("takes the pause threshold from the options", () => {
    const strokes = [stroke("s1", 1000, [p(0, 0, 0), p(10, 0, 100)]), stroke("s2", 1200, [p(0, 0, 0), p(10, 0, 100)])]

    expect(computeWritingMetrics(strokes, { pauseThreshold: 100 }).pauses).toEqual([
      { afterStrokeId: "s1", beforeStrokeId: "s2", duration: 100 },
    ])
  })
})
