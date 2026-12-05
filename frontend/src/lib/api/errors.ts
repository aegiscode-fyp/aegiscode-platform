/** Error shape returned by the backend: {"error": {"code", "message", "details"?}}. */
interface ErrorBody {
  error?: {
    code?: string;
    message?: string;
    details?: { loc?: string[]; msg?: string }[];
  };
}

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly fieldErrors: Record<string, string>;

  constructor(status: number, code: string, message: string, fieldErrors: Record<string, string> = {}) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.fieldErrors = fieldErrors;
  }

  static from(status: number, body: unknown): ApiError {
    const error = (body as ErrorBody | null)?.error;
    const fieldErrors: Record<string, string> = {};
    for (const detail of error?.details ?? []) {
      const field = detail.loc?.at(-1);
      if (field && detail.msg) fieldErrors[field] = detail.msg;
    }
    const fallback =
      status === 429
        ? "Too many attempts. Please wait a moment and try again."
        : status >= 500
          ? "The server had a problem. Please try again."
          : "Something went wrong.";
    return new ApiError(status, error?.code ?? "unknown", error?.message ?? fallback, fieldErrors);
  }
}

export function errorMessage(error: unknown): string {
  if (error instanceof ApiError) return error.message;
  if (error instanceof TypeError) return "Cannot reach the server. Check your connection.";
  return "Something went wrong.";
}
