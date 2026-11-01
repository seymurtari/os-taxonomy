---
dataset: "Marble Skill Taxonomy"
taxonomy_version: "v1"
exported: "2026-07-08T09:15:41.140Z"
tags:
  - "hub/home"
---

An open, structured taxonomy of **what children learn** across the primary/elementary years — 1,590 micro-topics wired into a prerequisite graph and aligned to curriculum standards. Produced by [Marble](https://withmarble.com).

> [!info] Generated vault
> Built by `scripts/build-obsidian.mjs` from the JSON in `data/` (taxonomy v1, exported 2026-07-08). Regenerating replaces `Topics/`, `Domains/`, `Subjects/`, `Curricula/` and the notes at the vault root, so keep your own notes elsewhere.

## At a glance

- 1,590 topics in 8 subjects and 56 domains
- 3,221 prerequisite links (2,025 hard, 1,196 soft)
- 7 curricula with 3,261 standards; 1,859 topic↔standard links
- 183 domain summaries

## Explore

- **[[Topics.base|Topic table]]** — every topic as a sortable, filterable table (Bases core plugin, Obsidian 1.9+). Views: all topics, by subject, by starting age, starting points.
- **Graph view** — preset to show only topic notes, coloured by subject (legend below). Each line is a prerequisite link. Open a topic and run *Open local graph* to see its neighbourhood.
- **Topic notes** (`Topics/<Subject>/<Domain>/`) — description, mastery evidence, assessment prompt, prerequisites and unlocks with the reason for each link, and aligned standards.
- **Search** by property, e.g. `[subject:Science] [age_start:7]`, `[prerequisite_count:0]`, or tag, e.g. `tag:#type/procedural`.

### Subjects

- [[Science]] · 547 topics · graph colour `#2a78d6`
- [[Mathematics]] · 503 topics · graph colour `#008300`
- [[English]] · 286 topics · graph colour `#e87ba4`
- [[History]] · 90 topics · graph colour `#eda100`
- [[Personal & Social Development]] · 88 topics · graph colour `#1baf7a`
- [[Life Skills]] · 37 topics · graph colour `#eb6834`
- [[Computing]] · 21 topics · graph colour `#4a3aa7`
- [[Learning to Learn]] · 18 topics · graph colour `#e34948`

### Curricula

- [[UK National Curriculum (2013)]] · 1,117 standards
- [[IB PYP PSPE]] · 138 standards · codes only
- [[C3 Social Studies]] · 338 standards · codes only
- [[Common Core ELA]] · 1,028 standards
- [[Common Core Math]] · 503 standards
- [[NGSS K-5]] · 78 standards · codes only
- [[NGSS Middle School]] · 59 standards · codes only

## Note names

Note names are topic names with characters that file systems or links reject removed (`:` becomes ` - `; `?`, `/` and similar are dropped or replaced); the original name is kept as an alias. Where several topics share a name, the domain is appended — e.g. [[Addition and subtraction word problems (Measurement)]] — then the age range, then the topic id if still needed.

In assessment prompts the dataset's `{{name}}` placeholder (the child's name) is replaced with "your child".

## License

Multi-licensed — read before reusing or redistributing:

- **The database** (collection, structure, IDs, topic↔topic and topic↔standard relationships): [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/).
- **Marble-authored text** (topic names, descriptions, evidence, assessment prompts, dependency reasons, domain summaries): [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/).
- **Curriculum standards** (the notes in `Curricula/`): each under its own upstream license — see [[Provenance]].

Attribution:

> Marble Skill Taxonomy (v1) · © Generative Spark, Inc. (Marble) · https://withmarble.com · licensed under ODbL 1.0 (database) and CC BY-SA 4.0 (content).
