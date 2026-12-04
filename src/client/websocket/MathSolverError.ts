import { ClientError } from "../shared/ClientError"
import type { TMathSolverAction, TMathSolverErrorPayload } from "./WebSocketClientMessage"

/**
 * @group Client
 * @summary Error the math solver answers a request with instead of its result
 * @remarks Rejects the request of the same `action` and `blockId`, for instance a task the server's solver does not support.
 */
export class MathSolverError extends Error {
  /** Code sent by the server, such as `math-solver.error` */
  readonly code?: string
  readonly action: TMathSolverAction
  /** `undefined` for `get-variable-definitions`, which is tied to no block */
  readonly blockId?: string

  constructor(action: TMathSolverAction, blockId: string | undefined, payload: TMathSolverErrorPayload) {
    super(payload.message || ClientError.UNKNOWN)
    this.name = "MathSolverError"
    this.code = payload.code
    this.action = action
    this.blockId = blockId
  }
}
