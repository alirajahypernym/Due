import { ApiError } from "./api";

/** Field errors and the form-level message of a failed request. */
export function formErrors(error: unknown): { fields: Record<string, string>; message: string | null; code?: string } {
  if (error instanceof ApiError) {
    const hasFields = Object.keys(error.fields).length > 0;
    return { fields: error.fields, message: hasFields ? null : error.message, code: error.code };
  }
  if (!error) return { fields: {}, message: null };
  return { fields: {}, message: "Something went wrong. Please try again." };
}
