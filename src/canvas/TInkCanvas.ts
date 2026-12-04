import type { TPenStyleAccessor } from "./TInteractiveInkCanvas"
import type { InkCanvas } from "./variants/InkCanvas"

/**
 * Public shape of {@link InkCanvas} — the INK_V2 canvas — derived from the class so it can never go
 * stale; the counterpart of {@link TInteractiveInkCanvas}.
 *
 * The managers under `manager/base` and `manager/debug` serve both variants, so they are typed against
 * a shape rather than a class: `EraseManager` takes `TInteractiveInkCanvas | TInkCanvas` and narrows
 * with a type guard. Both halves are structural, no shared manager names a concrete canvas, and neither
 * canvas has to exist for one of them to be tested.
 * @group Canvas
 */
export type TInkCanvas = Omit<InkCanvas, "penStyle"> & TPenStyleAccessor
