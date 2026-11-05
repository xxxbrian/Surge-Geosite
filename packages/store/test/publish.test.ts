import { describe, expect, test } from "vitest";

import { LATEST_KEY } from "../src/layout.js";
import { MemoryObjectStore } from "../src/memory.js";
import { collectGarbage, readLatest, switchLatest, touchLatest } from "../src/publish.js";

const T0 = new Date("2026-01-01T00:00:00Z");
const minutes = (count: number) => new Date(T0.getTime() + count * 60_000);

describe("latest state", () => {
  test("switches versions conditionally and keeps the previous one", async () => {
    const store = new MemoryObjectStore();
    const empty = await readLatest(store);
    expect(empty).toEqual({ state: null, etag: null });

    const first = await switchLatest(store, empty, { tag: "v1", builtAt: T0.toISOString() }, minutes(1));
    expect(first).toEqual({ schema: 1, current: { tag: "v1", builtAt: T0.toISOString() }, previous: null, checkedAt: minutes(1).toISOString() });
    // A second initializer that also saw no state loses.
    expect(await switchLatest(store, empty, { tag: "other", builtAt: T0.toISOString() }, minutes(1))).toBeNull();

    const afterFirst = await readLatest(store);
    const second = await switchLatest(store, afterFirst, { tag: "v2", builtAt: minutes(2).toISOString() }, minutes(2));
    expect(second?.current?.tag).toBe("v2");
    expect(second?.previous?.tag).toBe("v1");
    // A writer holding the stale etag cannot overwrite the newer state.
    expect(await touchLatest(store, afterFirst, minutes(3))).toBeNull();

    // Rebuilding the current tag keeps the older previous version.
    const rebuilt = await switchLatest(store, await readLatest(store), { tag: "v2", builtAt: minutes(4).toISOString() }, minutes(4));
    expect(rebuilt).toMatchObject({ current: { tag: "v2", builtAt: minutes(4).toISOString() }, previous: { tag: "v1" } });
  });

  test("touch records the check time without changing versions", async () => {
    const store = new MemoryObjectStore();
    await switchLatest(store, await readLatest(store), { tag: "v1", builtAt: T0.toISOString() }, minutes(1));
    const touched = await touchLatest(store, await readLatest(store), minutes(5));
    expect(touched).toMatchObject({ current: { tag: "v1" }, previous: null, checkedAt: minutes(5).toISOString() });
    expect((await readLatest(store)).state?.checkedAt).toBe(minutes(5).toISOString());
    expect(store.objects.has(LATEST_KEY)).toBe(true);
  });
});

describe("collectGarbage", () => {
  test("deletes old objects of versions that are not kept", async () => {
    let now = T0;
    const store = new MemoryObjectStore(() => now);
    for (const tag of ["v1", "v2", "v3"]) {
      await store.put(`versions/${tag}/manifest.json`, "{}");
      await store.put(`versions/${tag}/surge.pack`, "x");
    }
    await store.put("state/latest.json", "{}");
    now = minutes(30);
    await store.put("versions/v4/surge.pack", "in progress");

    const deleted = await collectGarbage(store, { keep: ["v3", "v2"], minAgeMs: 15 * 60_000, now: minutes(31) });
    expect(deleted).toEqual(["versions/v1/manifest.json", "versions/v1/surge.pack"]);
    expect([...store.objects.keys()].sort()).toEqual([
      "state/latest.json",
      "versions/v2/manifest.json",
      "versions/v2/surge.pack",
      "versions/v3/manifest.json",
      "versions/v3/surge.pack",
      "versions/v4/surge.pack"
    ]);
  });

  test("removes stray objects with invalid tags too", async () => {
    const store = new MemoryObjectStore(() => T0);
    await store.put("versions/../escape", "x");
    await store.put("versions/v1/manifest.json", "{}");
    expect(await collectGarbage(store, { keep: ["v1"], minAgeMs: 0, now: minutes(1) })).toEqual(["versions/../escape"]);
  });
});
