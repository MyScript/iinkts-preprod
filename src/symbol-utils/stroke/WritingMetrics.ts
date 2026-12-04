import { computeDistance } from "@/core"
import type { TStroke } from "@/symbol"

/**
 * How one stroke was written. Lengths are in canvas pixels, measured on the captured pointers
 * (before any transform); speeds are in pixels per second.
 * @group SymbolUtils
 */
export type TStrokeMetrics = {
  id: string
  /** Epoch milliseconds of the first pointer — the stroke's `creationTime`. */
  startTime: number
  /** Milliseconds between the first and the last pointer. */
  duration: number
  length: number
  averageSpeed: number
  maxSpeed: number
}

/**
 * How a set of strokes was written.
 * @group SymbolUtils
 */
export type TWritingMetrics = {
  /** One entry per stroke, in the order they were written. */
  strokes: TStrokeMetrics[]
  /** Gaps between two consecutive strokes that reach the pause threshold — the hesitations. */
  pauses: TWritingPause[]
  /** Milliseconds from the start of the first stroke to the end of the last one, pauses included. */
  duration: number
  /** Milliseconds the pen was actually moving: the sum of the stroke durations. */
  writingTime: number
  length: number
  /** Total length over {@link TWritingMetrics.writingTime}, so pauses do not slow it down. */
  averageSpeed: number
  maxSpeed: number
}

/**
 * A gap between the end of one stroke and the start of the next.
 * @group SymbolUtils
 */
export type TWritingPause = {
  afterStrokeId: string
  beforeStrokeId: string
  /** Milliseconds. */
  duration: number
}

/**
 * @group SymbolUtils
 */
export type TWritingMetricsOptions = {
  /** Minimum gap between two strokes, in milliseconds, to count as a pause. Defaults to 500. */
  pauseThreshold: number
}

const DEFAULT_PAUSE_THRESHOLD = 500

function toSpeed(length: number, milliseconds: number): number {
  return milliseconds > 0 ? (length / milliseconds) * 1000 : 0
}

function computeStrokeMetrics(stroke: TStroke): TStrokeMetrics {
  let length = 0
  let maxSpeed = 0
  for (let i = 1; i < stroke.pointers.length; i++) {
    const segment = computeDistance(stroke.pointers[i - 1], stroke.pointers[i])
    length += segment
    maxSpeed = Math.max(maxSpeed, toSpeed(segment, stroke.pointers[i].dt - stroke.pointers[i - 1].dt))
  }
  const duration = stroke.pointers[stroke.pointers.length - 1].dt - stroke.pointers[0].dt
  return {
    id: stroke.id,
    startTime: stroke.creationTime,
    duration,
    length,
    averageSpeed: toSpeed(length, duration),
    maxSpeed,
  }
}

/**
 * Writing metrics — speed, pauses and stroke order — computed locally from the timing every
 * captured pointer already carries. Nothing is sent to the server.
 * @group SymbolUtils
 */
export function computeWritingMetrics(
  strokes: readonly TStroke[],
  options?: Partial<TWritingMetricsOptions>
): TWritingMetrics {
  const strokeMetrics = strokes.map(computeStrokeMetrics).sort((a, b) => a.startTime - b.startTime)
  return {
    strokes: strokeMetrics,
    pauses: findPauses(strokeMetrics, options?.pauseThreshold ?? DEFAULT_PAUSE_THRESHOLD),
    ...sumStrokeMetrics(strokeMetrics),
  }
}

function sumStrokeMetrics(ordered: readonly TStrokeMetrics[]): Omit<TWritingMetrics, "strokes" | "pauses"> {
  if (!ordered.length) {
    return { duration: 0, writingTime: 0, length: 0, averageSpeed: 0, maxSpeed: 0 }
  }
  const end = Math.max(...ordered.map((s) => s.startTime + s.duration))
  const writingTime = ordered.reduce((sum, s) => sum + s.duration, 0)
  const length = ordered.reduce((sum, s) => sum + s.length, 0)
  return {
    duration: end - ordered[0].startTime,
    writingTime,
    length,
    averageSpeed: toSpeed(length, writingTime),
    maxSpeed: Math.max(...ordered.map((s) => s.maxSpeed)),
  }
}

function findPauses(ordered: readonly TStrokeMetrics[], threshold: number): TWritingPause[] {
  const pauses: TWritingPause[] = []
  for (let i = 1; i < ordered.length; i++) {
    const previous = ordered[i - 1]
    const duration = ordered[i].startTime - (previous.startTime + previous.duration)
    if (duration >= threshold) {
      pauses.push({ afterStrokeId: previous.id, beforeStrokeId: ordered[i].id, duration })
    }
  }
  return pauses
}
