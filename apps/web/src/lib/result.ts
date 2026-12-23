/** Why a data call did not succeed: `invalid` means the data was refused before any network call, `write_failed` means the server refused a write, `offline` means the request never reached the server (no connection, #73), `read_failed` means a read did not come back. */
export type DataErrorCode = 'invalid' | 'write_failed' | 'offline' | 'read_failed';

/** A failure as data: a code a caller can branch on and a message a person can read. */
export type DataError = { code: DataErrorCode; message: string };

/** The outcome of a call that can fail: its data, or the reason it did not work. Nothing is thrown. */
export type Result<T> = { ok: true; data: T } | { ok: false; error: DataError };

/** A success carrying `data`. */
export function ok<T>(data: T): Result<T> {
  return { ok: true, data };
}

/** A failure with a code and a message. */
export function fail(code: DataErrorCode, message: string): Result<never> {
  return { ok: false, error: { code, message } };
}
