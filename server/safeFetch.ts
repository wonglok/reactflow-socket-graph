/**
 * Server-side fetch wrapper that catches socket/stream failures (e.g.
 * `TCP.onStreamRead` errors) and turns them into readable Errors.
 */
export async function safeFetch(
  input: string | URL | Request,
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
      `Network request failed${message ? `: ${message}` : ""}.`,
      { cause: error }
    );
  }
}
