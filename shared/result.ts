// Expected failures are values; programmer errors throw.
// Channels never mix: do not catch a throw into a Result.

export interface AppError {
  /** Stable machine code — the part a caller can switch on. */
  code: string;
  message: string;
}

export type Result<T, E = AppError> =
  | { ok: true; value: T }
  | { ok: false; error: E };

export const ok = <T>(value: T): Result<T, never> => ({ ok: true, value });
export const err = <E>(error: E): Result<never, E> => ({ ok: false, error });
