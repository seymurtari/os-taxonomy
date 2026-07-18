#!/usr/bin/env node
/**
 * build-graph.mjs — compiles the dataset into a laid-out knowledge graph
 * for the interactive explorer in docs/.
 *
 * Layout: a deterministic radial "learning universe".
 *   - radius   = age (ageRange midpoint), young at the core, older at the rim
 *   - angle    = subject sector (span ∝ topic count), domains as contiguous
 *                sub-wedges inside their subject, so domains read as radial
 *                threads through the years
 *   - jitter   = seeded PRNG keyed on the topic id, so output is stable
 *
 * No dependencies. Reads data/, writes docs/graph-data.js.
 *
 *   node scripts/build-graph.mjs
 */

import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const load = (name) => JSON.parse(readFileSync(resolve(ROOT, 'data', name), 'utf8'));

const topicsFile = load('topics.json');
const depsFile = load('dependencies.json');
const standardsFile = load('curriculum-standards.json');
const manifest = load('manifest.json');

const topics = topicsFile.topics;
const deps = depsFile.dependencies;

// --- deterministic PRNG (mulberry32 seeded from the topic id) ---------------
const hash = (str) => {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
};
const mulberry32 = (seed) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

// --- geometry constants ------------------------------------------------------
const R_CORE = 250; // inner hole (title/legend live here visually)
const R_RIM = 1010; // outermost ring
const AGE_MIN = 5; // youngest ageRange midpoint in the data
const AGE_MAX = 14; // oldest ageRange midpoint in the data
const AXIS_GAP = 0.24; // the 12-o'clock gap that carries the age axis labels
const SECTOR_GAP = 0.045; // gap between adjacent subject sectors
const DOMAIN_GAP = 0.012; // gap between domains inside a sector
const MIN_SECTOR = 0.1; // floor so tiny subjects stay legible

const ageMid = (t) => (t.ageRangeStart + t.ageRangeEnd) / 2;
const radiusOf = (mid) =>
  R_CORE + ((Math.min(Math.max(mid, AGE_MIN), AGE_MAX) - AGE_MIN) / (AGE_MAX - AGE_MIN)) * (R_RIM - R_CORE);

// --- subject ordering: fixed categorical slot order, by topic count ----------
const subjectCounts = new Map();
for (const t of topics) subjectCounts.set(t.subject, (subjectCounts.get(t.subject) ?? 0) + 1);
const subjects = [...subjectCounts.entries()]
  .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
  .map(([name, count]) => ({ name, count }));
const subjectIndex = new Map(subjects.map((s, i) => [s.name, i]));

// domains per subject, ordered by count (stable ties by name)
for (const s of subjects) {
  const counts = new Map();
  for (const t of topics) {
    if (t.subject !== s.name) continue;
    counts.set(t.domain, (counts.get(t.domain) ?? 0) + 1);
  }
  s.domains = [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([name, count]) => ({ name, count }));
}

// --- angular allocation ------------------------------------------------------
// Total usable angle = 2π minus the axis gap and the 7 sector gaps.
const usable = Math.PI * 2 - AXIS_GAP - SECTOR_GAP * (subjects.length - 1);
let spans = subjects.map((s) => (s.count / topics.length) * usable);
// enforce a floor for tiny sectors, renormalising the rest
const deficit = spans.reduce((acc, sp) => acc + Math.max(0, MIN_SECTOR - sp), 0);
const surplusTotal = spans.reduce((acc, sp) => acc + Math.max(0, sp - MIN_SECTOR), 0);
spans = spans.map((sp) =>
  sp < MIN_SECTOR ? MIN_SECTOR : sp - (deficit * (sp - MIN_SECTOR)) / surplusTotal,
);

// The axis gap sits centred at 12 o'clock (angle -π/2); sectors run clockwise.
let cursor = -Math.PI / 2 + AXIS_GAP / 2;
for (let i = 0; i < subjects.length; i++) {
  const s = subjects[i];
  s.a0 = cursor;
  s.a1 = cursor + spans[i];
  cursor = s.a1 + SECTOR_GAP;

  // domain sub-wedges inside [a0, a1]
  const inner = spans[i] - DOMAIN_GAP * (s.domains.length - 1);
  let dCursor = s.a0;
  for (const d of s.domains) {
    d.a0 = dCursor;
    d.a1 = dCursor + (d.count / s.count) * inner;
    dCursor = d.a1 + DOMAIN_GAP;
  }
}

// --- place every topic -------------------------------------------------------
// Group by (subject, domain, half-year ring), spread evenly across the domain
// wedge, stagger radially when a ring gets crowded, jitter deterministically.
const groups = new Map(); // "subject␟domain␟ring" -> topic[]
for (const t of topics) {
  const key = `${t.subject}␟${t.domain}␟${ageMid(t)}`;
  if (!groups.has(key)) groups.set(key, []);
  groups.get(key).push(t);
}

const RING_STEP = (R_RIM - R_CORE) / ((AGE_MAX - AGE_MIN) * 2); // one half-year
const pos = new Map(); // id -> [x, y]
let crowded = 0;

for (const [key, members] of groups) {
  const [subjectName, domainName, ringStr] = key.split('␟');
  const s = subjects[subjectIndex.get(subjectName)];
  const d = s.domains.find((x) => x.name === domainName);
  const r = radiusOf(Number(ringStr));
  members.sort((a, b) => a.name.localeCompare(b.name));

  const span = d.a1 - d.a0;
  const step = span / members.length;
  if (step * r < 9) crowded++;

  for (let i = 0; i < members.length; i++) {
    const t = members[i];
    const rnd = mulberry32(hash(t.id));
    const angle = d.a0 + step * (i + 0.5) + (rnd() - 0.5) * step * 0.5;
    // radial stagger: alternate members lift/drop when the arc is tight
    const stagger = step * r < 12 ? (i % 2 === 0 ? -0.32 : 0.32) * RING_STEP : 0;
    const rr = r + stagger + (rnd() - 0.5) * RING_STEP * 0.55;
    pos.set(t.id, [
      Math.round(Math.cos(angle) * rr * 10) / 10,
      Math.round(Math.sin(angle) * rr * 10) / 10,
    ]);
  }
}

// --- compact node/edge tables ------------------------------------------------
const TYPES = ['CONCEPTUAL', 'PROCEDURAL', 'REPRESENTATIONAL', 'LANGUAGE', 'META'];
const idIndex = new Map(topics.map((t, i) => [t.id, i]));

const nodes = topics.map((t) => {
  const s = subjects[subjectIndex.get(t.subject)];
  const [x, y] = pos.get(t.id);
  return {
    id: t.id,
    n: t.name,
    s: subjectIndex.get(t.subject),
    d: s.domains.findIndex((dd) => dd.name === t.domain),
    t: TYPES.indexOf(t.type),
    a0: t.ageRangeStart,
    a1: t.ageRangeEnd,
    c: Math.round(t.centrality * 1000) / 1000,
    x,
    y,
    de: t.description,
    ev: t.evidence,
    st: t.standards,
  };
});

// edges as index triples: [topicIdx, prereqIdx, hard?1:0]
const edges = deps.map((d) => [
  idIndex.get(d.topicId),
  idIndex.get(d.prerequisiteId),
  d.strength === 'hard' ? 1 : 0,
]);
const reasons = deps.map((d) => d.reason);

// curricula lookup for the detail panel (short labels for standard keys)
const curricula = {};
for (const c of standardsFile.curricula) {
  curricula[c.slug] = { name: c.name, country: c.country, textIncluded: c.textIncluded };
}

const graph = {
  meta: {
    dataset: manifest.dataset,
    taxonomyVersion: manifest.taxonomyVersion,
    generatedAt: manifest.generatedAt,
    counts: manifest.counts,
    ageMin: AGE_MIN,
    ageMax: AGE_MAX,
    rCore: R_CORE,
    rRim: R_RIM,
    axisGap: AXIS_GAP,
  },
  types: TYPES,
  subjects: subjects.map((s) => ({
    name: s.name,
    count: s.count,
    a0: Math.round(s.a0 * 1e4) / 1e4,
    a1: Math.round(s.a1 * 1e4) / 1e4,
    domains: s.domains.map((d) => ({
      name: d.name,
      count: d.count,
      a0: Math.round(d.a0 * 1e4) / 1e4,
      a1: Math.round(d.a1 * 1e4) / 1e4,
    })),
  })),
  nodes,
  edges,
  reasons,
  curricula,
};

mkdirSync(resolve(ROOT, 'docs'), { recursive: true });
const payload = `window.MARBLE_GRAPH = ${JSON.stringify(graph)};\n`;
writeFileSync(resolve(ROOT, 'docs', 'graph-data.js'), payload);

console.log(
  `✓ docs/graph-data.js — ${nodes.length} nodes, ${edges.length} edges, ` +
    `${subjects.length} sectors, ${subjects.reduce((a, s) => a + s.domains.length, 0)} domain wedges, ` +
    `${(payload.length / 1024).toFixed(0)} KiB (${crowded} crowded rings staggered)`,
);
