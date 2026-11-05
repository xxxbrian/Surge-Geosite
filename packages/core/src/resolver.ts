import { GeositeResolveError } from "./errors.js";
import { normalizeListName } from "./parser.js";
import type { DomainRule, IncludeRule, ResolvedList, SourceEntry } from "./types.js";

interface Inclusion {
  source: string;
  mustAttrs: string[];
  banAttrs: string[];
}

interface WorkingList {
  name: string;
  inclusions: Inclusion[];
  rules: DomainRule[];
}

interface ResolvedState {
  rough: Map<string, DomainRule>;
  entries: DomainRule[];
}

export function resolveAllLists(parsed: Record<string, SourceEntry[]>): Record<string, ResolvedList> {
  const workingMap = buildWorkingMap(parsed);
  const resolved = new Map<string, ResolvedState>();

  const output: Record<string, ResolvedList> = {};
  for (const name of Array.from(workingMap.keys()).sort()) {
    output[name] = { name, entries: resolveList(name, workingMap, resolved, []).entries };
  }

  return output;
}

export function resolveOneList(parsed: Record<string, SourceEntry[]>, listName: string): ResolvedList {
  const normalized = normalizeListName(listName);
  const resolved = resolveAllLists(parsed);
  const target = resolved[normalized];
  if (!target) {
    throw new GeositeResolveError(`list does not exist: ${normalized}`);
  }
  return target;
}

function buildWorkingMap(parsed: Record<string, SourceEntry[]>): Map<string, WorkingList> {
  const map = new Map<string, WorkingList>();

  for (const listName of Object.keys(parsed)) {
    ensureWorkingList(map, normalizeListName(listName));
  }

  for (const [rawListName, entries] of Object.entries(parsed)) {
    const listName = normalizeListName(rawListName);
    const workingList = ensureWorkingList(map, listName);

    for (const entry of entries) {
      if (entry.type === "include") {
        registerInclusion(workingList, entry);
        continue;
      }

      workingList.rules.push(entry);

      for (const affiliation of entry.affiliations) {
        ensureWorkingList(map, affiliation).rules.push(entry);
      }
    }
  }

  return map;
}

function registerInclusion(list: WorkingList, includeRule: IncludeRule): void {
  list.inclusions.push({
    source: includeRule.sourceList,
    mustAttrs: includeRule.mustAttrs,
    banAttrs: includeRule.banAttrs
  });
}

function ensureWorkingList(map: Map<string, WorkingList>, name: string): WorkingList {
  const existing = map.get(name);
  if (existing) {
    return existing;
  }

  const created: WorkingList = {
    name,
    inclusions: [],
    rules: []
  };
  map.set(name, created);
  return created;
}

function resolveList(
  name: string,
  workingMap: Map<string, WorkingList>,
  resolved: Map<string, ResolvedState>,
  stack: string[]
): ResolvedState {
  const done = resolved.get(name);
  if (done) {
    return done;
  }

  if (stack.includes(name)) {
    throw new GeositeResolveError(`circular inclusion detected: ${[...stack, name].join(" -> ")}`);
  }

  const list = workingMap.get(name);
  if (!list) {
    throw new GeositeResolveError(`list does not exist: ${name}`);
  }

  const rough = new Map<string, DomainRule>();
  for (const rule of list.rules) {
    rough.set(rule.plain, rule);
  }

  for (const inclusion of list.inclusions) {
    if (!workingMap.has(inclusion.source)) {
      throw new GeositeResolveError(`list ${name} includes a non-existent list: ${inclusion.source}`);
    }

    const included = resolveList(inclusion.source, workingMap, resolved, [...stack, name]);
    // Filter the unpolished entries: a selective inclusion must keep rules that the
    // source list only dropped as redundant children of a parent filtered out here.
    for (const entry of included.rough.values()) {
      if (matchesAttrFilters(entry, inclusion)) {
        rough.set(entry.plain, entry);
      }
    }
  }

  const state: ResolvedState = { rough, entries: polishRules(rough.values()) };
  resolved.set(name, state);
  return state;
}

function matchesAttrFilters(rule: DomainRule, inclusion: Inclusion): boolean {
  if (inclusion.mustAttrs.length === 0 && inclusion.banAttrs.length === 0) {
    return true;
  }

  if (rule.attrs.length === 0) {
    return inclusion.mustAttrs.length === 0;
  }

  for (const mustAttr of inclusion.mustAttrs) {
    if (!rule.attrs.includes(mustAttr)) {
      return false;
    }
  }

  for (const banAttr of inclusion.banAttrs) {
    if (rule.attrs.includes(banAttr)) {
      return false;
    }
  }

  return true;
}

/**
 * Trims redundant `domain`/`full` subdomains the same way upstream does: a parent
 * domain trims attribute-less children, and a parent with attributes also trims
 * children carrying exactly the same attributes.
 */
function polishRules(rules: Iterable<DomainRule>): DomainRule[] {
  const finalRules: DomainRule[] = [];
  const queuedRules: DomainRule[] = [];
  const parents = new Set<string>();

  for (const rule of rules) {
    switch (rule.type) {
      case "regexp":
      case "keyword":
        finalRules.push(rule);
        break;
      case "domain":
        parents.add(rule.value);
        if (rule.attrs.length > 0) {
          parents.add(valueWithAttrs(rule));
        }
        queuedRules.push(rule);
        break;
      case "full":
        queuedRules.push(rule);
        break;
      default:
        break;
    }
  }

  for (const queuedRule of queuedRules) {
    let parent = queuedRule.attrs.length === 0 ? queuedRule.value : valueWithAttrs(queuedRule);
    if (queuedRule.type === "full") {
      // `domain:example.org` also covers `full:example.org`.
      parent = `.${parent}`;
    }

    let redundant = false;
    for (let dot = parent.indexOf("."); dot !== -1; dot = parent.indexOf(".")) {
      parent = parent.slice(dot + 1);
      if (parents.has(parent)) {
        redundant = true;
        break;
      }
    }

    if (!redundant) {
      finalRules.push(queuedRule);
    }
  }

  finalRules.sort((left, right) => compareBytes(left.plain, right.plain));
  return finalRules;
}

/** `sub.example.org:@attr1,@attr2`, the plain form without its type prefix. */
function valueWithAttrs(rule: DomainRule): string {
  return rule.plain.slice(rule.type.length + 1);
}

function compareBytes(left: string, right: string): number {
  if (left === right) {
    return 0;
  }
  return left < right ? -1 : 1;
}
