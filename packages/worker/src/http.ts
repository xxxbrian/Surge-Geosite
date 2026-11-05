/** Fresh for five minutes at the edge and in clients; a new version also purges the edge cache. */
export const CACHE_FRESH = "public, max-age=300, stale-while-revalidate=60";
export const CACHE_ERROR = "public, max-age=60";

const COMMON_HEADERS = {
  "x-robots-tag": "noindex",
  "access-control-allow-origin": "*"
} as const;

export function respond(status: number, body: BodyInit | null, headers: Record<string, string>): Response {
  return new Response(body, { status, headers: { ...COMMON_HEADERS, ...headers } });
}

export function text(status: number, message: string, cacheControl = CACHE_ERROR, extra: Record<string, string> = {}): Response {
  return respond(status, `${message}\n`, { "content-type": "text/plain; charset=utf-8", "cache-control": cacheControl, ...extra });
}

export function unavailable(message: string): Response {
  return text(503, message, "no-store", { "retry-after": "60" });
}

/** Answers with 304 when the client already holds `etag`, otherwise with the body. */
export function conditional(request: Request, etag: string, headers: Record<string, string>, body: () => Promise<BodyInit | null>): Promise<Response> | Response {
  const allHeaders = { ...headers, etag, "cache-control": headers["cache-control"] ?? CACHE_FRESH };
  if (matchesIfNoneMatch(request.headers.get("if-none-match"), etag)) {
    return respond(304, null, allHeaders);
  }
  return body().then((content) => respond(200, content, allHeaders));
}

export function matchesIfNoneMatch(header: string | null, etag: string): boolean {
  if (!header) return false;
  const target = stripWeak(etag);
  return header.split(",").some((candidate) => {
    const value = candidate.trim();
    return value === "*" || stripWeak(value) === target;
  });
}

function stripWeak(etag: string): string {
  return etag.startsWith("W/") ? etag.slice(2) : etag;
}
