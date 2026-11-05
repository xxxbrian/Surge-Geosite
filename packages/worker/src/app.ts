import { R2ObjectStore, type Codecs, type ObjectStore, type R2BucketLike } from "@surge-geosite/store";

import { readConfig } from "./config.js";
import { unavailable } from "./http.js";
import { refresh, type RefreshOutcome } from "./refresh.js";
import { parseRoute } from "./routes.js";
import { serve } from "./serve.js";
import type { FetchLike } from "./upstream.js";
import { Versions } from "./versions.js";

export interface AppDeps {
  fetch: FetchLike;
  now: () => Date;
  codecs: () => Promise<Codecs>;
  /** Drops cached responses after a new version goes live; failures are logged and ignored. */
  purgeCache?: () => Promise<void>;
  /** Overrides the R2 adapter, for tests. */
  store?: (env: Env) => ObjectStore;
}

interface BucketState {
  store: ObjectStore;
  versions: Versions;
  refreshing: Promise<RefreshOutcome> | null;
}

export function createApp(deps: AppDeps) {
  const states = new WeakMap<object, BucketState>();

  function stateOf(env: Env): BucketState {
    let state = states.get(env.GEOSITE_BUCKET);
    if (!state) {
      const store = deps.store?.(env) ?? new R2ObjectStore(env.GEOSITE_BUCKET as unknown as R2BucketLike);
      state = { store, versions: new Versions(store, () => deps.now().getTime()), refreshing: null };
      states.set(env.GEOSITE_BUCKET, state);
    }
    return state;
  }

  /** One refresh at a time per isolate; concurrent callers share it. */
  function runRefresh(env: Env): Promise<RefreshOutcome> {
    const state = stateOf(env);
    state.refreshing ??= (async () => {
      const started = Date.now();
      try {
        const outcome = await refresh({ store: state.store, config: readConfig(env), fetch: deps.fetch, codecs: deps.codecs, now: deps.now });
        log("geosite.refresh", { ...outcome, durationMs: Date.now() - started });
        if (outcome.action === "published") {
          state.versions.reset();
          await deps.purgeCache?.().catch((error: unknown) => log("geosite.purge_failed", { error: describe(error) }));
        }
        return outcome;
      } catch (error) {
        log("geosite.refresh_failed", { error: describe(error), durationMs: Date.now() - started });
        throw error;
      } finally {
        state.refreshing = null;
      }
    })();
    return state.refreshing;
  }

  return {
    async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
      if (request.method !== "GET" && request.method !== "HEAD") {
        return new Response("method not allowed\n", { status: 405, headers: { allow: "GET, HEAD" } });
      }

      let response: Response;
      try {
        response = await serve(parseRoute(new URL(request.url).pathname), request, {
          versions: stateOf(env).versions,
          onMissingVersion: () => ctx.waitUntil(runRefresh(env).catch(() => undefined))
        });
      } catch (error) {
        log("geosite.request_failed", { path: new URL(request.url).pathname, error: describe(error) });
        response = unavailable("geosite temporarily unavailable");
      }
      return request.method === "HEAD" ? new Response(null, response) : response;
    },

    async scheduled(_controller: ScheduledController, env: Env, _ctx: ExecutionContext): Promise<void> {
      await runRefresh(env);
    }
  };
}

function log(event: string, fields: Record<string, unknown>): void {
  console.log(JSON.stringify({ event, ...fields }));
}

function describe(error: unknown): string {
  return error instanceof Error ? `${error.name}: ${error.message}` : String(error);
}
