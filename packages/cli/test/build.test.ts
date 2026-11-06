import { mkdtemp, mkdir, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { Writable } from "node:stream";
import { gzipSync, inflateSync, zstdDecompressSync } from "node:zlib";

import { writeTar } from "@surge-geosite/store";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import { runCli } from "../src/index.js";

let root: string;

beforeEach(async () => {
  root = await mkdtemp(path.join(tmpdir(), "geosite-cli-"));
  vi.spyOn(console, "log").mockImplementation(() => undefined);
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});

afterEach(async () => {
  vi.restoreAllMocks();
  await rm(root, { recursive: true, force: true });
});

async function dataDir(lists: Record<string, string>): Promise<string> {
  const dir = path.join(root, `data-${Object.keys(lists).join("-")}`);
  await mkdir(dir, { recursive: true });
  for (const [name, text] of Object.entries(lists)) await writeFile(path.join(dir, name), text);
  return dir;
}

async function show(args: string[]): Promise<{ code: number; body: Buffer }> {
  const chunks: Buffer[] = [];
  const out = new Writable({ write(chunk, _encoding, done) { chunks.push(Buffer.from(chunk)); done(); } });
  const code = await runCli(["show", "--out-dir", path.join(root, "out"), ...args], out);
  return { code, body: Buffer.concat(chunks) };
}

describe("build", () => {
  test("writes a version from a data directory and serves every format", async () => {
    const data = await dataDir({ demo: "# Demo list used by the command line tests.\n\nexample.com\ncn.example.org @cn\nregexp:^cdn[0-9]+\\.example\\.io$\n" });
    expect(await runCli(["build", "--data-dir", data, "--out-dir", path.join(root, "out")])).toBe(0);
    expect(await readdir(path.join(root, "out", "versions"))).toEqual(["local"]);

    expect((await show(["surge", "demo@cn"])).body.toString()).toBe("DOMAIN-SUFFIX,cn.example.org\n");
    expect((await show(["surge", "demo", "--mode", "strict"])).body.toString()).toBe("DOMAIN-SUFFIX,cn.example.org\nDOMAIN-SUFFIX,example.com\n");

    const srs = (await show(["srs", "demo"])).body;
    expect([...srs.subarray(0, 4)]).toEqual([0x53, 0x52, 0x53, 1]);
    expect(inflateSync(srs.subarray(4))[0]).toBe(1);
    expect(zstdDecompressSync((await show(["mrs", "demo"])).body).subarray(0, 4).toString("latin1")).toBe("MRS\u0001");

    const detail = JSON.parse((await show(["list", "demo"])).body.toString());
    expect(detail).toMatchObject({ name: "demo", description: "Demo list used by the command line tests.", tag: "local" });
    expect(JSON.parse((await show(["manifest"])).body.toString())).toMatchObject({ tag: "local", stats: { lists: 1 } });
  });

  test("takes the tag from an upstream archive and keeps two versions", async () => {
    const out = path.join(root, "out");
    for (const tag of ["20260101000000", "20260102000000", "20260103000000"]) {
      const archive = path.join(root, `${tag}.tar.gz`);
      const tar = writeTar([{ path: `domain-list-community-${tag}/data/demo`, data: new TextEncoder().encode(`${tag}.example\n`) }]);
      await writeFile(archive, gzipSync(tar));
      expect(await runCli(["build", "--archive", archive, "--out-dir", out])).toBe(0);
    }
    expect((await readdir(path.join(out, "versions"))).sort()).toEqual(["20260102000000", "20260103000000"]);
    expect((await show(["surge", "demo"])).body.toString()).toBe("DOMAIN-SUFFIX,20260103000000.example\n");
    expect((await show(["surge", "demo", "--tag", "20260102000000"])).body.toString()).toBe("DOMAIN-SUFFIX,20260102000000.example\n");
  });

  test("rejects ambiguous sources and invalid tags", async () => {
    const data = await dataDir({ demo: "example.com\n" });
    expect(await runCli(["build", "--out-dir", path.join(root, "out")])).toBe(1);
    expect(await runCli(["build", "--data-dir", data, "--archive", "x.tar.gz"])).toBe(1);
    expect(await runCli(["build", "--data-dir", data, "--tag", "../escape", "--out-dir", path.join(root, "out")])).toBe(1);
  });
});

describe("show", () => {
  test("reports missing versions and artifacts", async () => {
    expect((await show(["manifest"])).code).toBe(1);
    await runCli(["build", "--data-dir", await dataDir({ demo: "example.com\n" }), "--out-dir", path.join(root, "out")]);
    expect((await show(["surge", "missing"])).code).toBe(1);
    expect((await show(["srs", "demo@cn"])).code).toBe(1);
    expect((await show(["surge", "demo", "--mode", "loose"])).code).toBe(1);
    expect((await show(["list"])).code).toBe(1);
  });
});
