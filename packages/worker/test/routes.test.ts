import { describe, expect, test } from "vitest";

import { parseRoute } from "../src/routes.js";

describe("parseRoute", () => {
  test.each([
    ["/geosite", { kind: "index" }],
    ["/geosite/google", { kind: "artifact", format: "surge", mode: "balanced", name: "google", filter: null }],
    ["/geosite/strict/apple@cn", { kind: "artifact", format: "surge", mode: "strict", name: "apple", filter: "cn" }],
    ["/geosite/full/category-ads-all%40!cn", { kind: "artifact", format: "surge", mode: "full", name: "category-ads-all", filter: "!cn" }],
    ["/geosite/Google@", { kind: "artifact", format: "surge", mode: "balanced", name: "google", filter: null }],
    ["/geosite/strict", { kind: "artifact", format: "surge", mode: "balanced", name: "strict", filter: null }],
    ["/geosite-srs/google@cn", { kind: "artifact", format: "srs", mode: undefined, name: "google", filter: "cn" }],
    ["/geosite-mrs/github", { kind: "artifact", format: "mrs", mode: undefined, name: "github", filter: null }],
    ["/geosite-meta", { kind: "manifest" }],
    ["/geosite-meta/google", { kind: "detail", name: "google" }]
  ])("%s", (path, route) => {
    expect(parseRoute(path)).toEqual(route);
  });

  test.each([
    ["/geosite/%E0%A4%A", 400],
    ["/geosite/goo gle", 400],
    ["/geosite/google@c_n", 400],
    ["/geosite-meta/a.b", 400],
    ["/geosite-meta/a/b", 404],
    ["/geosite/unknown-mode/google", 404],
    ["/geosite-srs", 404],
    ["/geosite-srs/a/b", 404],
    ["/", 404]
  ])("%s → %i", (path, status) => {
    expect(parseRoute(path)).toMatchObject({ kind: "error", status });
  });
});
