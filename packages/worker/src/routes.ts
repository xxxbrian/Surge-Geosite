import type { RegexMode } from "@surge-geosite/core";
import { isValidName, type ArtifactFormat } from "@surge-geosite/store";

export const DEFAULT_MODE: RegexMode = "balanced";
const MODES: readonly string[] = ["strict", "balanced", "full"];

export type Route =
  | { kind: "index" }
  | { kind: "artifact"; format: ArtifactFormat; mode: RegexMode | undefined; name: string; filter: string | null }
  | { kind: "manifest" }
  | { kind: "detail"; name: string }
  | { kind: "page"; mode: RegexMode; name: string; filter: string | null }
  | { kind: "error"; status: 400 | 404; message: string };

/**
 * Public paths:
 * - `/geosite`: list index (`{ name: tags[] }`)
 * - `/geosite/<name[@tag]>`, `/geosite/<mode>/<name[@tag]>`: Surge rule sets
 * - `/geosite-srs/<name[@tag]>`, `/geosite-mrs/<name[@tag]>`: sing-box and mihomo rule sets
 * - `/geosite-meta`, `/geosite-meta/<name>`: version manifest and list details
 * - `/geosite-meta/page/<mode>/<name[@tag]>`: bounded preview and data for one list page
 */
export function parseRoute(pathname: string): Route {
  const [head, ...rest] = pathname.slice(1).split("/");
  const segments: string[] = [];
  for (const segment of rest) {
    try {
      segments.push(decodeURIComponent(segment));
    } catch {
      return { kind: "error", status: 400, message: "invalid path encoding" };
    }
  }

  switch (head) {
    case "geosite": {
      if (segments.length === 0) return { kind: "index" };
      if (segments.length === 1) return artifact("surge", DEFAULT_MODE, segments[0] ?? "");
      if (segments.length === 2 && MODES.includes(segments[0] ?? "")) {
        return artifact("surge", segments[0] as RegexMode, segments[1] ?? "");
      }
      break;
    }
    case "geosite-srs":
    case "geosite-mrs":
      if (segments.length === 1) return artifact(head === "geosite-srs" ? "srs" : "mrs", undefined, segments[0] ?? "");
      break;
    case "geosite-meta": {
      if (segments.length === 3 && segments[0] === "page" && MODES.includes(segments[1] ?? "")) {
        const selected = artifact("surge", segments[1] as RegexMode, segments[2] ?? "");
        return selected.kind === "artifact"
          ? { kind: "page", mode: segments[1] as RegexMode, name: selected.name, filter: selected.filter }
          : selected;
      }
      if (segments.length === 0) return { kind: "manifest" };
      const name = (segments[0] ?? "").trim().toLowerCase();
      if (segments.length === 1) {
        return isValidName(name) ? { kind: "detail", name } : { kind: "error", status: 400, message: "invalid name" };
      }
      break;
    }
  }
  return { kind: "error", status: 404, message: "not found" };
}

function artifact(format: ArtifactFormat, mode: RegexMode | undefined, nameWithFilter: string): Route {
  const normalized = nameWithFilter.trim().toLowerCase();
  const at = normalized.indexOf("@");
  const name = at === -1 ? normalized : normalized.slice(0, at);
  const filter = at === -1 || at === normalized.length - 1 ? null : normalized.slice(at + 1);
  if (!isValidName(name) || (filter !== null && !isValidName(filter))) {
    return { kind: "error", status: 400, message: "invalid name" };
  }
  return { kind: "artifact", format, mode, name, filter };
}
