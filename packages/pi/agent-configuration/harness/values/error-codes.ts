export const MISSING_FILE_CODE = "ENOENT";
export const EXISTING_FILE_CODE = "EEXIST";
export const NO_SUCH_PROCESS_CODE = "ESRCH";

export function hasErrorCode(error: unknown, code: string): boolean {
  return error instanceof Error && "code" in error && error.code === code;
}
