/**
 * fetch wrapper that converts network/stream failures (e.g. socket resets or
 * `TCP.onStreamRead` errors) into a predictable Error while preserving caller
 * aborts.
 */
export async function safeFetch(
  input: RequestInfo | URL,
  init?: RequestInit
): Promise<Response> {
  try {
    return await fetch(input, init);
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") {
      throw error;
    }
    const message =
      error instanceof Error && error.message
        ? error.message
        : String(error ?? "");
    throw new Error(
      `Network request failed${message ? `: ${message}` : ""}. Check your connection and try again.`,
      { cause: error }
    );
  }
}
