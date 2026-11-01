# Changelog

All notable changes to the Marble Skill Taxonomy dataset are documented here.
Dataset releases are versioned independently of the taxonomy `version` field
(the underlying taxonomy is `v1`).

## [Unreleased]

### Added
- **Interactive knowledge-graph explorer** (`docs/`) — a dependency-free radial
  map of the full taxonomy (age radiates outward, subjects as sectors, domains
  as wedges, prerequisite threads between). Search, subject/age/strength
  filters, per-topic detail with prerequisite tracing and a topologically
  sorted learning path, light + dark themes. GitHub Pages-ready.
- `scripts/build-graph.mjs` — deterministic layout compiler that regenerates
  `docs/graph-data.js` from `data/`.
- **Obsidian vault** (`obsidian/`) — the dataset as linked Markdown notes: a
  note per topic (properties, evidence, assessment prompt, prerequisites and
  unlocks with reasons, aligned standards), hub notes per subject, domain and
  curriculum, a `Topics.base` table, and a graph preset coloured by subject.
- `scripts/build-obsidian.mjs` — deterministic generator that regenerates
  `obsidian/` from `data/`.

## [1.0.0] — 2026-07-08

Initial public release.

### Included
- **1,590 micro-topics** across 8 subjects (`data/topics.json`).
- **3,221 prerequisite dependencies** with `hard`/`soft` strength + reasons (`data/dependencies.json`).
- **7 curricula / 3,261 standards** with 1,859 topic↔standard links (`data/curriculum-standards.json`).
- **183 domain clusters** (`data/clusters.json`).
- JSON Schemas + a dependency-free validator.

### Curriculum text shipped
- **Full text:** UK National Curriculum (OGL v3.0), Common Core ELA + Math (CCSS Public License).
- **Codes only** (verbatim text omitted pending rights clearance): NGSS K-5 + Middle School, C3 Framework, IB PYP PSPE. See [PROVENANCE.md](PROVENANCE.md).

### Excluded
- Semantic embeddings (derived / recomputable).
- All per-child and user data (never published).
