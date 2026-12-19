import type { ErrorCode } from "@kripto/protocol";

/**
 * Domain error carrying a protocol `ErrorCode`.
 * Caught centrally in `MessageRouter.dispatch` and converted into a standard `res` error frame.
 */
export class RelayError extends Error {
  public readonly code: ErrorCode;

  constructor(code: ErrorCode, message: string) {
    super(message);
    this.name = "RelayError";
    this.code = code;
  }
}
