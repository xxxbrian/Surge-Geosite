import { isValidTag } from "@surge-geosite/store";

import type { WorkerConfig } from "./config.js";

export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

/** Reads the latest release tag from the redirect of the release page, without downloading anything. */
export async function latestReleaseTag(config: WorkerConfig, fetchImpl: FetchLike): Promise<string> {
  const response = await fetchImpl(config.releaseUrl, {
    method: "HEAD",
    redirect: "manual",
    headers: { "user-agent": config.userAgent }
  });
  const location = response.headers.get("location");
  if (response.status < 300 || response.status >= 400 || !location) {
    throw new Error(`upstream release lookup returned ${response.status} without a redirect`);
  }
  const match = /\/releases\/tag\/([^/?#]+)/.exec(new URL(location, config.releaseUrl).pathname);
  const tag = match?.[1] ? decodeURIComponent(match[1]) : "";
  if (!isValidTag(tag)) throw new Error(`upstream release redirect has no valid tag: ${location}`);
  return tag;
}

export async function downloadArchive(config: WorkerConfig, tag: string, fetchImpl: FetchLike): Promise<Uint8Array> {
  const response = await fetchImpl(config.archiveUrl(tag), { headers: { "user-agent": config.userAgent } });
  if (!response.ok) throw new Error(`upstream archive download returned ${response.status}`);
  return new Uint8Array(await response.arrayBuffer());
}
