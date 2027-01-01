import "server-only";
import { refresh } from "next/cache";
import { ResponseError } from "@/api/generated";
import type { Problem } from "./save-form";

/** Makes a change for a Server Action. Also loads the page again when it failed, because a part may be saved. */
export async function attempt(
  change: () => Promise<Problem | void>,
): Promise<Problem> {
  try {
    return (await change()) ?? undefined;
  } catch (error) {
    if (error instanceof ResponseError) {
      const { status } = error.response;
      if (status === 403) return "notAllowed";
      if (status === 409) return "nameTaken";
      if (status === 422) return "details";
    }
    console.error(error);
    return "unknown";
  } finally {
    refresh();
  }
}
