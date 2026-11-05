export interface WorkerConfig {
  /** Page that redirects to the latest upstream release, e.g. `…/releases/latest`. */
  releaseUrl: string;
  /** Source archive URL of a release tag. */
  archiveUrl(tag: string): string;
  userAgent: string;
}

const DEFAULT_RELEASE_URL = "https://github.com/v2fly/domain-list-community/releases/latest";
const DEFAULT_ARCHIVE_URL = "https://github.com/v2fly/domain-list-community/archive/refs/tags/{tag}.tar.gz";
const DEFAULT_USER_AGENT = "surge-geosite/3";

export function readConfig(env: Partial<Pick<Env, "UPSTREAM_RELEASE_URL" | "UPSTREAM_ARCHIVE_URL" | "UPSTREAM_USER_AGENT">>): WorkerConfig {
  const archiveTemplate = env.UPSTREAM_ARCHIVE_URL || DEFAULT_ARCHIVE_URL;
  if (!archiveTemplate.includes("{tag}")) throw new Error("UPSTREAM_ARCHIVE_URL must contain {tag}");
  return {
    releaseUrl: env.UPSTREAM_RELEASE_URL || DEFAULT_RELEASE_URL,
    archiveUrl: (tag) => archiveTemplate.replaceAll("{tag}", encodeURIComponent(tag)),
    userAgent: env.UPSTREAM_USER_AGENT || DEFAULT_USER_AGENT
  };
}
