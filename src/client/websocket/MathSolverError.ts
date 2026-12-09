import { ClientError } from "../shared/ClientError"
import type { TMathSolverAction, TMathSolverErrorPayload } from "./WebSocketClientMessage"

/** What the server answers when its certificate enables only the basic solver, not the symbolic one */
const BASIC_SOLVER_ONLY = /not supported by basic solver/i

function explain(serverMessage: string | undefined): string {
  if (serverMessage && BASIC_SOLVER_ONLY.test(serverMessage)) {
    return ClientError.SYMBOLIC_SOLVER_NOT_LICENSED
  }
  return serverMessage || ClientError.UNKNOWN
}

/**
 * @group Client
 * @summary Error the math solver answers a request with instead of its result
 * @remarks Rejects the request of the same `action` and `blockId`, for instance a task the server's solver does not support.
 * A task the server's certificate does not enable the symbolic solver for gets {@link ClientError.SYMBOLIC_SOLVER_NOT_LICENSED}
 * as `message`; `serverMessage` keeps what the server said.
 */
export class MathSolverError extends Error {
  /** Code sent by the server, such as `math-solver.error` */
  readonly code?: string
  readonly action: TMathSolverAction
  /** `undefined` for `get-variable-definitions`, which is tied to no block */
  readonly blockId?: string
  /** Message sent by the server, as is */
  readonly serverMessage?: string

  constructor(action: TMathSolverAction, blockId: string | undefined, payload: TMathSolverErrorPayload) {
    super(explain(payload.message))
    this.name = "MathSolverError"
    this.code = payload.code
    this.action = action
    this.blockId = blockId
    this.serverMessage = payload.message
  }
}
