// A namespace import keeps the module loadable on runtimes without Workers Caching.
import * as workers from "cloudflare:workers";

import { createApp } from "./app.js";
import { createCodecs } from "./codecs.js";

const app = createApp({
  fetch: (input, init) => fetch(input, init),
  now: () => new Date(),
  codecs: createCodecs,
  purgeCache: async () => {
    if (typeof workers.cache?.purge !== "function") return;
    const result = await workers.cache.purge({ purgeEverything: true });
    if (!result.success) throw new Error(result.errors.map((error) => error.message).join("; "));
  }
});

export default {
  fetch: app.fetch,
  scheduled: app.scheduled
} satisfies ExportedHandler<Env>;
