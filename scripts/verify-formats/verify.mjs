#!/usr/bin/env node
// Verify the core sing-box (.srs) and mihomo (.mrs) encoders against upstream Go code.
//
// Usage:
//   pnpm --filter @surge-geosite/core build
//   node scripts/verify-formats/verify.mjs --data-dir ./domain-list-community/data \
//     [--harness BIN] [--out-dir DIR] [--list google,github] [--sample 300] [--published-dir DIR]
//
// For every resolved list this:
//   1. encodes with the TypeScript encoders and compresses with node:zlib;
//   2. writes reference files with the upstream Go writers (srs.Write v1 and
//      mihomo ConvertToMrs) and compares the uncompressed payloads byte-for-byte;
//   3. decodes our files with the upstream readers and compares the decoded sets
//      with what sing-geosite / meta-rules-converter would produce;
//   4. matches sampled hostnames with the official matchers and compares the
//      answers with v2fly semantics computed here.
// --published-dir may hold geosite-google.srs and google.mrs from upstream to
// diff against our "google" list.

import { spawnSync } from "node:child_process";
import { mkdir, mkdtemp, readdir, readFile, stat, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import zlib from "node:zlib";

const VALID_LIST_FILE_NAME = /^[a-z0-9!-]+$/;
const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const coreDist = path.resolve(scriptDir, "../../packages/core/dist");

function getArg(name, fallback) {
  const withEq = process.argv.find((arg) => arg.startsWith(`${name}=`));
  if (withEq) {
    return withEq.slice(name.length + 1);
  }
  const idx = process.argv.indexOf(name);
  if (idx !== -1) {
    const value = process.argv[idx + 1];
    if (value === undefined || value.startsWith("--")) throw new Error(`missing value for ${name}`);
    return value;
  }
  return fallback;
}

async function importCore(relative) {
  return import(pathToFileURL(path.join(coreDist, relative)).href);
}

async function loadLists(dataDir) {
  const entries = await readdir(dataDir, { withFileTypes: true });
  const output = {};
  for (const entry of entries) {
    if (entry.isFile() && VALID_LIST_FILE_NAME.test(entry.name)) {
      output[entry.name] = await readFile(path.join(dataDir, entry.name), "utf8");
    }
  }
  return output;
}

function buildHarness(outDir) {
  const bin = path.join(outDir, "verify-formats-bin");
  const result = spawnSync("go", ["build", "-o", bin, "."], {
    cwd: scriptDir,
    env: { ...process.env, CGO_ENABLED: "0" },
    stdio: "inherit"
  });
  if (result.status !== 0) throw new Error("go build of the harness failed");
  return bin;
}

function runHarness(bin, args) {
  const result = spawnSync(bin, args, { encoding: "utf8", maxBuffer: 1 << 30 });
  if (result.error) throw result.error;
  return result;
}

function decodeFiles(bin, files) {
  const decoded = new Map();
  for (let index = 0; index < files.length; index += 100) {
    const result = runHarness(bin, files.slice(index, index + 100));
    for (const line of result.stdout.split("\n")) {
      if (line.startsWith("{")) {
        const value = JSON.parse(line);
        decoded.set(value.file, value);
      }
    }
  }
  return decoded;
}

// --- expectations, written independently of the encoders -------------------

const byteOrder = (left, right) => (left < right ? -1 : left > right ? 1 : 0);
const sorted = (values) => [...values].sort(byteOrder);
const uniq = (values) => [...new Set(values)];

/** SagerNet/sing-geosite main.go parse(), then Matcher.Dump() normalization. */
function expectedSrs(entries) {
  const domain = new Set();
  const suffix = [];
  const keyword = [];
  const regex = [];
  for (const entry of entries) {
    if (entry.type === "domain") {
      if (entry.value.includes(".")) domain.add(entry.value);
      suffix.push(`.${entry.value}`);
    } else if (entry.type === "full") {
      domain.add(entry.value);
    } else if (entry.type === "keyword") {
      keyword.push(entry.value);
    } else {
      regex.push(entry.value);
    }
  }
  const items = { domain: sorted(domain), domainSuffix: uniq(suffix), domainKeyword: uniq(keyword), domainRegex: uniq(regex) };
  // Dump folds "x" + ".x" back into suffix "x".
  const dumpDomain = new Set(items.domain);
  const dumpSuffix = [];
  for (const value of items.domainSuffix) {
    const root = value.slice(1);
    if (dumpDomain.has(root)) {
      dumpDomain.delete(root);
      dumpSuffix.push(root);
    } else {
      dumpSuffix.push(value);
    }
  }
  const empty = items.domain.length + items.domainSuffix.length + keyword.length + regex.length === 0;
  return {
    items,
    rules: empty ? [] : [{ domain: sorted(dumpDomain), domainSuffix: sorted(dumpSuffix), domainKeyword: items.domainKeyword, domainRegex: items.domainRegex }]
  };
}

/** meta-rules-converter input/geosite.go mapping + DomainSet.Foreach/DumpMrs output. */
function expectedMrs(entries) {
  const rules = [];
  let dropped = 0;
  const keys = new Set();
  for (const entry of entries) {
    if (entry.type === "domain") {
      rules.push(`+.${entry.value}`);
      keys.add(entry.value);
      keys.add(`.${entry.value}`);
    } else if (entry.type === "full") {
      rules.push(entry.value);
      keys.add(entry.value);
    } else {
      dropped += 1;
    }
  }
  const dump = [];
  for (const key of keys) {
    if (key.startsWith(".")) {
      if (!keys.has(key.slice(1))) dump.push(key);
    } else {
      dump.push(keys.has(`.${key}`) ? `+.${key}` : key);
    }
  }
  return { rules, count: rules.length, dropped, keys: sorted(keys), dump: sorted(dump) };
}

/** RE2 -> JS where the translation is unambiguous; null means "cannot judge". */
function compileRe2(pattern) {
  let source = pattern;
  let flags = "u";
  if (source.startsWith("(?i)")) {
    source = source.slice(4);
    flags += "i";
  }
  try {
    return new RegExp(source, flags);
  } catch {
    return null;
  }
}

/**
 * v2fly semantics. `singGeosite` applies sing-geosite's one deviation: a dotless
 * domain:x only becomes domain_suffix ".x", so the bare name x does not match.
 * `domainOnly` ignores keyword/regexp (mihomo domain behavior).
 * Returns true/false, or null when only an untranslatable regex could decide.
 */
function makeMatcher(entries, { singGeosite, domainOnly }) {
  const rules = entries
    .filter((entry) => !domainOnly || entry.type === "domain" || entry.type === "full")
    .map((entry) => ({ ...entry, regex: entry.type === "regexp" ? compileRe2(entry.value) : undefined }));
  return (host) => {
    let unknown = false;
    for (const rule of rules) {
      const value = rule.value;
      switch (rule.type) {
        case "domain":
          if (host.endsWith(`.${value}`) || (host === value && (!singGeosite || value.includes(".")))) return true;
          break;
        case "full":
          if (host === value) return true;
          break;
        case "keyword":
          if (host.includes(value)) return true;
          break;
        case "regexp":
          if (rule.regex === null) unknown = true;
          else if (rule.regex.test(host)) return true;
          break;
      }
    }
    return unknown ? null : false;
  };
}

function mulberry32(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hashName(name) {
  let hash = 2166136261;
  for (const char of name) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619);
  return hash >>> 0;
}

const regexHostCache = new Map();

/** Up to three pool hosts the regex accepts, so regex rules see positive cases. */
function regexHosts(pattern, globalPool) {
  if (!regexHostCache.has(pattern)) {
    const regex = compileRe2(pattern);
    const hosts = [];
    for (let index = 0; regex && index < globalPool.length && hosts.length < 3; index += 1) {
      for (const host of [globalPool[index], `www.${globalPool[index]}`]) {
        if (hosts.length < 3 && regex.test(host)) hosts.push(host);
      }
    }
    regexHostCache.set(pattern, hosts);
  }
  return regexHostCache.get(pattern);
}

function sampleHosts(name, entries, globalPool, sampleSize) {
  const random = mulberry32(hashName(name));
  const picked = entries.length <= sampleSize
    ? entries
    : Array.from({ length: sampleSize }, () => entries[Math.floor(random() * entries.length)]);
  const hosts = new Set(["example.org", "localhost", "com", "cn", "a.b.c.d.e.f.g.example.net"]);
  for (const entry of picked) {
    const value = entry.value;
    if (entry.type === "domain" || entry.type === "full") {
      const parent = value.includes(".") ? value.slice(value.indexOf(".") + 1) : "";
      for (const host of [value, `www.${value}`, `a.b.c.${value}`, `x${value}`, `${value}.example`, parent]) {
        if (host) hosts.add(host);
      }
    } else if (entry.type === "keyword") {
      hosts.add(value);
      hosts.add(`pre-${value}.example.com`);
      if (value.length > 1) hosts.add(`${value.slice(1)}.example.com`);
    }
  }
  for (const entry of entries) {
    if (entry.type === "regexp") {
      for (const host of regexHosts(entry.value, globalPool)) hosts.add(host);
    }
  }
  for (let index = 0; index < 50 && globalPool.length > 0; index += 1) {
    hosts.add(globalPool[Math.floor(random() * globalPool.length)]);
  }
  return [...hosts];
}

const same = (left, right) => JSON.stringify(left) === JSON.stringify(right);

function bytesEqual(left, right) {
  return left.length === right.length && left.every((byte, index) => byte === right[index]);
}

async function main() {
  const dataDir = getArg("--data-dir");
  if (!dataDir) throw new Error("--data-dir is required");
  const outDir = getArg("--out-dir") ?? (await mkdtemp(path.join(os.tmpdir(), "verify-formats-")));
  await mkdir(outDir, { recursive: true });
  const harness = getArg("--harness") ?? buildHarness(outDir);
  const sampleSize = Number(getArg("--sample", "300"));
  const only = getArg("--list")?.split(",").map((name) => name.trim().toLowerCase());
  const publishedDir = getArg("--published-dir");

  const { buildResolvedListsFromText } = await importCore("pipeline.js");
  const { encodeSingBoxRuleSet } = await importCore("formats/srs.js");
  const { encodeMihomoDomainSet } = await importCore("formats/mrs.js");

  const resolved = buildResolvedListsFromText(await loadLists(path.resolve(dataDir)));
  const names = Object.keys(resolved)
    .map((name) => name.toLowerCase())
    .filter((name) => !only || only.includes(name))
    .sort(byteOrder);
  const globalPool = [];
  for (const list of Object.values(resolved)) {
    for (const entry of list.entries) {
      if ((entry.type === "domain" || entry.type === "full") && globalPool.length < 200_000) globalPool.push(entry.value);
    }
  }

  const jobs = [];
  const manifest = { dir: outDir, lists: [] };
  const sizes = { srs: 0, mrs: 0, mrsZstd19: 0, goSrs: 0, goMrs: 0 };

  for (const name of names) {
    const entries = resolved[name.toUpperCase()].entries;
    const srsParts = encodeSingBoxRuleSet(entries);
    const mrsParts = encodeMihomoDomainSet(entries);
    const srsFile = Buffer.concat([srsParts.header, zlib.deflateSync(srsParts.payload, { level: 9 })]);
    const mrsFile = zlib.zstdCompressSync(mrsParts.payload);
    sizes.srs += srsFile.length;
    sizes.mrs += mrsFile.length;
    sizes.mrsZstd19 += zlib.zstdCompressSync(mrsParts.payload, {
      params: { [zlib.constants.ZSTD_c_compressionLevel]: 19 }
    }).length;

    const srs = expectedSrs(entries);
    const mrs = expectedMrs(entries);
    const hosts = sampleHosts(name, entries, globalPool, sampleSize);
    const srsPath = path.join(outDir, `${name}.srs`);
    const mrsPath = path.join(outDir, `${name}.mrs`);
    await writeFile(srsPath, srsFile);
    await writeFile(mrsPath, mrsFile);
    await writeFile(`${srsPath}.hosts`, `${hosts.join("\n")}\n`);
    await writeFile(`${mrsPath}.hosts`, `${hosts.join("\n")}\n`);

    manifest.lists.push({
      name,
      domain: srs.items.domain,
      domain_suffix: srs.items.domainSuffix,
      domain_keyword: srs.items.domainKeyword,
      domain_regex: srs.items.domainRegex,
      mrs_rules: mrs.rules
    });
    jobs.push({ name, entries, srsParts, mrsParts, srs, mrs, hosts, srsPath, mrsPath });
  }

  const manifestPath = path.join(outDir, "manifest.json");
  await writeFile(manifestPath, JSON.stringify(manifest));
  const encoded = runHarness(harness, ["encode", manifestPath]);
  if (encoded.status !== 0) throw new Error(`harness encode failed: ${encoded.stderr}`);

  const decoded = decodeFiles(harness, jobs.flatMap((job) => [job.srsPath, job.mrsPath]));

  const failures = [];
  const stats = {
    lists: jobs.length,
    srsBytesEqual: 0,
    mrsBytesEqual: 0,
    mrsEmpty: 0,
    hostsChecked: 0,
    hostsSkipped: 0,
    srsHostsMatched: 0,
    mrsHostsMatched: 0,
    regexOnlyMatches: 0,
    untranslatableRegexes: 0
  };
  const fail = (name, reason) => failures.push(`${name}: ${reason}`);

  for (const job of jobs) {
    const { name } = job;

    // 1. byte-for-byte payloads against the upstream writers.
    const goSrs = await readFile(path.join(outDir, `${name}.go.srs`));
    sizes.goSrs += goSrs.length;
    if (!bytesEqual(goSrs.subarray(0, 4), job.srsParts.header)) fail(name, "srs header differs from srs.Write");
    else if (!bytesEqual(zlib.inflateSync(goSrs.subarray(4)), job.srsParts.payload)) fail(name, "srs payload differs from srs.Write");
    else stats.srsBytesEqual += 1;

    if (job.mrs.rules.length === 0) {
      stats.mrsEmpty += 1;
    } else {
      const goMrsPath = path.join(outDir, `${name}.go.mrs`);
      sizes.goMrs += (await stat(goMrsPath)).size;
      const goMrs = zlib.zstdDecompressSync(await readFile(goMrsPath));
      if (!bytesEqual(goMrs, job.mrsParts.payload)) fail(name, "mrs payload differs from ConvertToMrs");
      else stats.mrsBytesEqual += 1;
    }

    // 2. decoded sets.
    const srsOut = decoded.get(job.srsPath);
    if (!srsOut || srsOut.error) {
      fail(name, `srs decode error: ${srsOut?.error ?? "missing"}`);
    } else {
      const rules = (srsOut.rules ?? []).map((rule) => ({
        domain: rule.domain ?? [],
        domainSuffix: rule.domain_suffix ?? [],
        domainKeyword: rule.domain_keyword ?? [],
        domainRegex: rule.domain_regex ?? []
      }));
      if (srsOut.version !== 1) fail(name, `srs version ${srsOut.version}`);
      if (!same(rules, job.srs.rules)) fail(name, "srs decoded rules differ from sing-geosite mapping");
    }

    const mrsOut = decoded.get(job.mrsPath);
    if (!mrsOut || mrsOut.error) {
      fail(name, `mrs decode error: ${mrsOut?.error ?? "missing"}`);
    } else {
      if (mrsOut.behavior !== 0) fail(name, `mrs behavior ${mrsOut.behavior}`);
      if (mrsOut.count !== job.mrs.count) fail(name, `mrs count ${mrsOut.count} != ${job.mrs.count}`);
      if (job.mrsParts.dropped !== job.mrs.dropped) fail(name, `dropped ${job.mrsParts.dropped} != ${job.mrs.dropped}`);
      if (!same(mrsOut.keys ?? [], job.mrs.keys)) fail(name, "mrs DomainSet keys differ");
      if (job.mrs.rules.length === 0) {
        if (mrsOut.dump_error !== "empty rule") fail(name, `empty mrs dump: ${mrsOut.dump_error}`);
      } else if (!same(mrsOut.dump ?? [], job.mrs.dump)) {
        fail(name, "mrs DumpMrs output differs");
      }
    }

    // 3. official matchers vs v2fly semantics.
    const srsExpect = makeMatcher(job.entries, { singGeosite: true, domainOnly: false });
    const mrsExpect = makeMatcher(job.entries, { singGeosite: false, domainOnly: true });
    const regexOnly = makeMatcher(job.entries.filter((entry) => entry.type === "regexp"), { singGeosite: true, domainOnly: false });
    const nonRegex = makeMatcher(job.entries.filter((entry) => entry.type !== "regexp"), { singGeosite: true, domainOnly: false });
    stats.untranslatableRegexes += job.entries.filter((entry) => entry.type === "regexp" && compileRe2(entry.value) === null).length;
    job.hosts.forEach((host, index) => {
      const srsWant = srsExpect(host);
      if (srsOut?.matches?.[index]) stats.srsHostsMatched += 1;
      if (mrsOut?.matches?.[index]) stats.mrsHostsMatched += 1;
      if (regexOnly(host) === true && nonRegex(host) === false) stats.regexOnlyMatches += 1;
      if (srsWant === null) {
        stats.hostsSkipped += 1;
      } else if (srsOut?.matches?.[index] !== srsWant) {
        fail(name, `srs Match(${host}) = ${srsOut?.matches?.[index]}, want ${srsWant}`);
      }
      if (mrsOut?.matches?.[index] !== mrsExpect(host)) {
        fail(name, `mrs Has(${host}) = ${mrsOut?.matches?.[index]}, want ${mrsExpect(host)}`);
      }
      stats.hostsChecked += 1;
    });
  }

  console.log(JSON.stringify({ outDir, ...stats, failures: failures.length, sizes }, null, 2));
  for (const failure of failures.slice(0, 40)) console.log(`FAIL ${failure}`);

  if (publishedDir) comparePublished(harness, publishedDir, outDir);
  process.exitCode = failures.length === 0 ? 0 : 1;
}

function comparePublished(harness, publishedDir, outDir) {
  const decoded = decodeFiles(harness, [
    path.join(publishedDir, "geosite-google.srs"),
    path.join(outDir, "google.srs"),
    path.join(publishedDir, "google.mrs"),
    path.join(outDir, "google.mrs")
  ]);
  const [upSrs, ourSrs, upMrs, ourMrs] = [...decoded.values()];
  const diff = (label, upstream = [], ours = []) => {
    const up = new Set(upstream);
    const our = new Set(ours);
    const onlyUpstream = [...up].filter((value) => !our.has(value));
    const onlyOurs = [...our].filter((value) => !up.has(value));
    console.log(
      `published ${label}: upstream=${up.size} ours=${our.size} common=${up.size - onlyUpstream.length}` +
        ` onlyUpstream=${JSON.stringify(onlyUpstream.slice(0, 8))}${onlyUpstream.length > 8 ? `(+${onlyUpstream.length - 8})` : ""}` +
        ` onlyOurs=${JSON.stringify(onlyOurs.slice(0, 8))}${onlyOurs.length > 8 ? `(+${onlyOurs.length - 8})` : ""}`
    );
  };
  const upRules = upSrs.rules ?? [];
  const ourRules = ourSrs.rules ?? [];
  console.log(`published srs version upstream=${upSrs.version} ours=${ourSrs.version} rules upstream=${upRules.length} ours=${ourRules.length}`);
  for (const field of ["domain", "domain_suffix", "domain_keyword", "domain_regex"]) {
    diff(`srs ${field}`, upRules[0]?.[field], ourRules[0]?.[field]);
  }
  console.log(`published mrs count upstream=${upMrs.count} ours=${ourMrs.count}`);
  diff("mrs keys", upMrs.keys, ourMrs.keys);
  diff("mrs dump", upMrs.dump, ourMrs.dump);
}

await main();
