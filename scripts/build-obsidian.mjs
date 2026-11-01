#!/usr/bin/env node
/**
 * build-obsidian.mjs — compiles the dataset into an Obsidian vault in obsidian/.
 *
 * Output (all generated; regenerating overwrites it):
 *   Marble Skill Taxonomy.md        home note: counts, navigation, licensing
 *   Provenance.md                   PROVENANCE.md (required upstream notices)
 *   Topics.base                     Bases table over every topic note
 *   Topics/<Subject>/<Domain>/*.md  one note per micro-topic
 *   Domains/*.md                    domain hubs: summaries + topic lists
 *   Subjects/*.md                   subject hubs: domain lists
 *   Curricula/*.md                  one note per curriculum, a heading per standard
 *   .obsidian/graph.json            graph preset: topics only, coloured by subject
 *   .obsidian/types.json            property types (numbers stay numbers)
 *
 * Every prerequisite edge appears twice: as a link under "Prerequisites" in
 * the dependent topic, and under "Unlocks" in the prerequisite. Wikilinks
 * resolve by file name, so every note name is unique vault-wide
 * (case-insensitively, since macOS and Windows file systems fold case).
 *
 * No dependencies. Reads data/ and PROVENANCE.md, writes obsidian/.
 *
 *   node scripts/build-obsidian.mjs
 */

import { readFileSync, writeFileSync, mkdirSync, rmSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const VAULT = resolve(ROOT, 'obsidian');
const load = (name) => JSON.parse(readFileSync(resolve(ROOT, 'data', name), 'utf8'));

const topics = load('topics.json').topics;
const deps = load('dependencies.json').dependencies;
const curricula = load('curriculum-standards.json').curricula;
const clusters = load('clusters.json').clusters;
const manifest = load('manifest.json');

// --- presentation config -----------------------------------------------------
const HOME = 'Marble Skill Taxonomy';
const PROVENANCE = 'Provenance';

// Short note names for the curricula (fallback: the curriculum's full name).
const CURRICULUM_LABELS = {
  'uk-nc-2013': 'UK National Curriculum (2013)',
  'ccss-ela': 'Common Core ELA',
  'ccss-math': 'Common Core Math',
  'ngss-k5': 'NGSS K-5',
  'ngss-ms': 'NGSS Middle School',
  'c3-social-studies': 'C3 Social Studies',
  'ib-pyp-pspe': 'IB PYP PSPE',
};
// Which standard field forms the H2 sections of a curriculum note. Values are
// shown as-is; sections appear in order of first appearance unless listed.
const CURRICULUM_GROUP_FIELD = { 'uk-nc-2013': 'subject', 'ccss-ela': 'strand', 'ccss-math': 'gradeLevel' };
const CURRICULUM_GROUP_ORDER = {
  'ccss-math': ['K', '1', '2', '3', '4', '5', '6', '7', '8', 'High School', 'K-12'],
};
// Standard fields rendered as their own paragraphs (the rest go in the meta line).
const PROSE_FIELDS = ['description', 'notesAndGuidance', 'workingScientifically'];

// Subject colours, matching the explorer in docs/ (--s1..--s8, light theme),
// assigned in the explorer's order: topic count desc, then name.
const PALETTE = ['#2a78d6', '#008300', '#e87ba4', '#eda100', '#1baf7a', '#eb6834', '#4a3aa7', '#e34948'];

// --- helpers -------------------------------------------------------------------
// Codepoint comparison: locale-independent, so output is identical everywhere.
const cmp = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
const by = (...keys) => (a, b) => {
  for (const k of keys) {
    const r = cmp(k(a), k(b));
    if (r) return r;
  }
  return 0;
};
const groupBy = (xs, key) => {
  const m = new Map();
  for (const x of xs) {
    const k = key(x);
    if (!m.has(k)) m.set(k, []);
    m.get(k).push(x);
  }
  return m;
};
const plural = (n, one, many = `${one}s`) => `${n.toLocaleString('en-US')} ${n === 1 ? one : many}`;
const ages = (lo, hi) => (lo === hi ? `age ${lo}` : `ages ${lo}–${hi}`);
const lower = (s) => s.toLowerCase();
const slug = (s) => lower(s).replace(/&/g, ' ').replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '');
const camelToLabel = (k) => {
  const words = k.replace(/([a-z0-9])([A-Z])/g, '$1 $2').toLowerCase();
  return words[0].toUpperCase() + words.slice(1);
};

// A file name that is legal on Windows, macOS and Linux and usable as a
// wikilink target (Obsidian reserves # ^ [ ] | in link targets).
const WINDOWS_RESERVED = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i;
const fileName = (s) => {
  let out = s
    .replace(/\s*:\s*/g, ' - ')
    .replace(/[\\/]/g, '-')
    .replace(/[*"<>|?#^[\]]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[. ]+$/, '')
    .replace(/^\.+/, '');
  if (!out || WINDOWS_RESERVED.test(out)) out = `${out}_`;
  return out;
};

// Escape dataset text for inline Markdown. Authored *emphasis* is kept; what
// is escaped would otherwise change meaning in Obsidian: $ (LaTeX), [ ] (links,
// checkboxes), ~ (strikethrough), <tag, #tag, %% (comments), == (highlight),
// a trailing " ^id" (block id), and block-level markers at the start.
const md = (s) =>
  s
    .replace(/\\/g, '\\\\')
    .replace(/[$[\]~]/g, '\\$&')
    .replace(/<(?=[A-Za-z!/?])/g, '\\<')
    .replace(/#(?=[^\s#])/g, '\\#')
    .replace(/%%/g, '%\\%')
    .replace(/==/g, '=\\=')
    .replace(/(\s)\^(?=[A-Za-z0-9-]+$)/, '$1\\^')
    .replace(/^([>+*-]|\d+[.)])(?=\s)/, '\\$1');
// Inside emphasis markers, also neutralise * and _.
const mdStrict = (s) => md(s).replace(/[*_]/g, '\\$&');

// YAML scalars: JSON strings are valid YAML double-quoted scalars.
const y = (v) => (typeof v === 'string' ? JSON.stringify(v) : String(v));
const frontmatter = (fields) => {
  const lines = ['---'];
  for (const [k, v] of Object.entries(fields)) {
    if (v === undefined) continue;
    if (Array.isArray(v)) {
      if (v.length === 0) lines.push(`${k}: []`);
      else lines.push(`${k}:`, ...v.map((x) => `  - ${y(x)}`));
    } else lines.push(`${k}: ${y(v)}`);
  }
  lines.push('---');
  return lines.join('\n');
};

// --- note-name registry ----------------------------------------------------------
// Every note gets a unique (case-insensitive) base name. `display` is what the
// reader sees in links: the dataset's own name plus any disambiguating suffix.
const taken = new Map(); // lower(base) -> owner description
const claim = (base, owner) => {
  const key = lower(base);
  if (taken.has(key)) throw new Error(`note name collision: "${base}" (${owner} vs ${taken.get(key)})`);
  taken.set(key, owner);
  return base;
};
const isFree = (base) => !taken.has(lower(base));
const note = (display, folder, owner) => {
  const base = claim(fileName(display), owner);
  return { base, display, path: folder ? `${folder}/${base}.md` : `${base}.md` };
};
const link = (n, display = n.display, sub = '') => {
  const target = sub ? `${n.base}#${sub}` : n.base;
  return target === display ? `[[${target}]]` : `[[${target}|${display}]]`;
};

const homeNote = note(HOME, '', 'home');
const provenanceNote = note(PROVENANCE, '', 'provenance');

// subjects, in the explorer's order (count desc, then name)
const subjectCounts = new Map();
for (const t of topics) subjectCounts.set(t.subject, (subjectCounts.get(t.subject) ?? 0) + 1);
const subjectNames = [...subjectCounts.keys()].sort((a, b) => subjectCounts.get(b) - subjectCounts.get(a) || cmp(a, b));
if (subjectNames.length > PALETTE.length) throw new Error('more subjects than palette colours');
const subjects = new Map(
  subjectNames.map((name, i) => [
    name,
    { name, color: PALETTE[i], folder: fileName(name), ...note(name, 'Subjects', `subject ${name}`) },
  ]),
);
for (const c of clusters) {
  if (!subjects.has(c.subject)) throw new Error(`cluster subject without topics: ${c.subject}`);
}

// curricula + their standards
const curriculumNotes = curricula.map((c) => {
  const label = CURRICULUM_LABELS[c.slug] ?? c.name;
  return { ...c, label, ...note(label, 'Curricula', `curriculum ${c.slug}`) };
});
const standardByKey = new Map();
for (const c of curriculumNotes) {
  for (const s of c.topics) standardByKey.set(s.key, { curriculum: c, standard: s });
}

// domains: every (subject, domain) seen in topics or in cluster summaries
const domainKey = (subject, domain) => `${subject}\u0000${domain}`;
const domainPairs = new Map();
for (const x of [...topics, ...clusters]) domainPairs.set(domainKey(x.subject, x.domain), [x.subject, x.domain]);
const domains = new Map();
for (const [key, [subject, domain]] of [...domainPairs].sort(by(([k]) => k))) {
  const display = [domain, `${domain} (domain)`, `${domain} (${subject} domain)`].find((d) => isFree(fileName(d)));
  if (!display) throw new Error(`cannot name domain note: ${subject} / ${domain}`);
  domains.set(key, { subject, domain, folder: fileName(domain), ...note(display, 'Domains', `domain ${key}`) });
}

// topics: names repeat across domains (and once within one), so disambiguate
// each clash group with the mildest suffix that makes the whole group unique
const topicById = new Map();
const SUFFIXES = [
  () => '',
  (t) => ` (${t.domain})`,
  (t) => ` (${t.domain}, ${ages(t.ageRangeStart, t.ageRangeEnd)})`,
  (t) => ` (${t.domain}, ${t.id})`,
];
const clashGroups = groupBy([...topics].sort(by((t) => lower(fileName(t.name)), (t) => t.id)), (t) => lower(fileName(t.name)));
for (const group of clashGroups.values()) {
  const displays = SUFFIXES.map((suffix) => group.map((t) => t.name + suffix(t))).find((ds) => {
    const keys = ds.map((d) => lower(fileName(d)));
    return new Set(keys).size === keys.length && keys.every((k) => !taken.has(k));
  });
  if (!displays) throw new Error(`cannot disambiguate topics: ${group.map((t) => t.id).join(', ')}`);
  group.forEach((t, i) => {
    const subject = subjects.get(t.subject);
    const domain = domains.get(domainKey(t.subject, t.domain));
    topicById.set(t.id, { t, ...note(displays[i], `Topics/${subject.folder}/${domain.folder}`, `topic ${t.id}`) });
  });
}

// --- graph ---------------------------------------------------------------------------
const prereqsOf = new Map(topics.map((t) => [t.id, []]));
const unlocksOf = new Map(topics.map((t) => [t.id, []]));
for (const d of deps) {
  if (!topicById.has(d.topicId) || !topicById.has(d.prerequisiteId)) throw new Error(`dangling edge ${d.topicId} -> ${d.prerequisiteId}`);
  prereqsOf.get(d.topicId).push(d);
  unlocksOf.get(d.prerequisiteId).push(d);
}
const STRENGTH_RANK = { hard: 0, soft: 1 };
const edgeOrder = (otherOf) =>
  by(
    (d) => STRENGTH_RANK[d.strength] ?? 9,
    (d) => String(topicById.get(otherOf(d)).t.ageRangeStart).padStart(3, '0'),
    (d) => lower(topicById.get(otherOf(d)).display),
  );

// dependency reasons sometimes cite topics by id — turn those into links
const TOPIC_ID = /(?<![A-Za-z0-9_-])mt_[A-Za-z0-9_-]{10}(?![A-Za-z0-9_-])/g;
const linkIds = (text) => text.replace(TOPIC_ID, (id) => (topicById.has(id) ? link(topicById.get(id)) : id));

// --- writers ---------------------------------------------------------------------------
const files = new Map(); // vault-relative path -> content
const emit = (path, content) => {
  if (files.has(path)) throw new Error(`duplicate output path: ${path}`);
  files.set(path, content.replace(/\n{3,}/g, '\n\n').trimEnd() + '\n');
};

const typeLabel = (type) => type.toLowerCase();
const CHILD = 'your child';

// topic notes
for (const { t, ...n } of topicById.values()) {
  const subject = subjects.get(t.subject);
  const domain = domains.get(domainKey(t.subject, t.domain));
  const prereqs = [...prereqsOf.get(t.id)].sort(edgeOrder((d) => d.prerequisiteId));
  const unlocks = [...unlocksOf.get(t.id)].sort(edgeOrder((d) => d.topicId));
  const edgeLine = (d, other) => `- ${link(topicById.get(other))} · ${d.strength} — ${linkIds(md(d.reason))}`;

  const body = [
    frontmatter({
      id: t.id,
      aliases: n.base === t.name ? undefined : [t.name],
      subject: t.subject,
      domain: t.domain,
      type: t.type,
      age_start: t.ageRangeStart,
      age_end: t.ageRangeEnd,
      centrality: t.centrality,
      prerequisite_count: prereqs.length,
      unlock_count: unlocks.length,
      standards: t.standards,
      tags: [`subject/${slug(t.subject)}`, `type/${slug(t.type)}`],
    }),
    '',
    `${link(subject)} › ${link(domain, t.domain)} · ${ages(t.ageRangeStart, t.ageRangeEnd)} · ${typeLabel(t.type)}`,
    '',
    md(t.description),
    '',
    '## Evidence of mastery',
    '',
    ...(t.evidence.length ? t.evidence.map((e) => `- ${md(e)}`) : ['*None listed.*']),
    '',
    '## Assessment prompt',
    '',
    `> ${md(t.assessmentPrompt.replace(/\{\{name\}\}/g, CHILD))}`,
    '',
    `## Prerequisites (${prereqs.length})`,
    '',
    prereqs.length
      ? '*Learn these first (hard = required, soft = helpful).*'
      : '*None — this is a starting point.*',
    '',
    ...prereqs.map((d) => edgeLine(d, d.prerequisiteId)),
    '',
    `## Unlocks (${unlocks.length})`,
    '',
    unlocks.length ? '*Topics that build on this one.*' : '*Nothing in the taxonomy builds on this topic yet.*',
    '',
    ...unlocks.map((d) => edgeLine(d, d.topicId)),
    '',
    `## Curriculum standards (${t.standards.length})`,
    '',
    ...(t.standards.length
      ? t.standards.map((key) => {
          const hit = standardByKey.get(key);
          if (!hit) throw new Error(`topic ${t.id}: unknown standard ${key}`);
          const { curriculum: c, standard: s } = hit;
          const label = link(c, `${c.label} ${s.code}`, s.code);
          if (!c.textIncluded) return `- ${label} — *code only (text not redistributed)*`;
          const { title, description } = s.data ?? {};
          const head = title && title !== s.code ? `**${mdStrict(title)}**: ` : '';
          return `- ${label} — ${head}${description ? md(description) : ''}`.trimEnd();
        })
      : ['*Not mapped to a curriculum standard in this release.*']),
  ];
  emit(n.path, body.join('\n'));
}

// domain notes
const topicsByDomain = groupBy([...topicById.values()], ({ t }) => domainKey(t.subject, t.domain));
const clustersByDomain = groupBy(clusters, (c) => domainKey(c.subject, c.domain));
const ageSpan = (list) =>
  list.length ? ages(Math.min(...list.map(({ t }) => t.ageRangeStart)), Math.max(...list.map(({ t }) => t.ageRangeEnd))) : null;
for (const [key, d] of domains) {
  const list = (topicsByDomain.get(key) ?? []).sort(
    by(
      ({ t }) => String(t.ageRangeStart).padStart(3, '0'),
      ({ t }) => String(t.ageRangeEnd).padStart(3, '0'),
      ({ display }) => lower(display),
    ),
  );
  const summaries = (clustersByDomain.get(key) ?? []).sort((a, b) => a.ageRangeStart - b.ageRangeStart);
  const body = [
    frontmatter({ subject: d.subject, domain: d.domain, topic_count: list.length, tags: ['hub/domain'] }),
    '',
    [link(subjects.get(d.subject)), plural(list.length, 'topic'), ageSpan(list)].filter(Boolean).join(' · '),
    '',
    '## What children learn here',
    '',
    ...(summaries.length
      ? summaries.flatMap((c) => [`### Ages ${c.ageRangeStart}+`, '', md(c.summary), ''])
      : ['*No summary in this release.*', '']),
    `## Topics (${list.length})`,
    '',
    ...(list.length
      ? list.map(({ t, ...n }) => `- ${link(n)} · ${ages(t.ageRangeStart, t.ageRangeEnd)} · ${typeLabel(t.type)}`)
      : ['*No topics in this release reference this domain — only its summaries are published.*']),
  ];
  emit(d.path, body.join('\n'));
}

// subject notes
for (const s of subjects.values()) {
  const own = [...domains.entries()].filter(([, d]) => d.subject === s.name);
  const all = [...topicById.values()].filter(({ t }) => t.subject === s.name);
  const rows = own
    .map(([key, d]) => ({ d, list: topicsByDomain.get(key) ?? [] }))
    .sort((a, b) => b.list.length - a.list.length || cmp(a.d.domain, b.d.domain));
  const body = [
    frontmatter({ subject: s.name, topic_count: all.length, tags: ['hub/subject'] }),
    '',
    `${plural(all.length, 'topic')} in ${plural(rows.filter((r) => r.list.length).length, 'domain')} · ${ageSpan(all)}`,
    '',
    '## Domains',
    '',
    ...rows.map(({ d, list }) =>
      `- ${link(d, d.domain)} · ${[plural(list.length, 'topic'), ageSpan(list)].filter(Boolean).join(' · ')}`,
    ),
  ];
  emit(s.path, body.join('\n'));
}

// curriculum notes: H2 per group, H3 per standard (heading text = code, which
// is what topic notes link to: [[Curriculum#code]])
const topicsByStandard = new Map();
for (const n of topicById.values()) {
  for (const key of n.t.standards) {
    if (!topicsByStandard.has(key)) topicsByStandard.set(key, []);
    topicsByStandard.get(key).push(n);
  }
}
for (const c of curriculumNotes) {
  const field = CURRICULUM_GROUP_FIELD[c.slug];
  const groups = groupBy(c.topics, (s) => (field ? (s.data?.[field] ?? 'Other') : 'Codes'));
  const order = CURRICULUM_GROUP_ORDER[c.slug] ?? [];
  const rank = (g) => (order.includes(g) ? order.indexOf(g) : order.length);
  const groupNames = [...groups.keys()].sort((a, b) => rank(a) - rank(b)); // stable: first appearance otherwise
  const headings = new Set(groupNames);
  for (const s of c.topics) {
    if (headings.has(s.code)) throw new Error(`${c.slug}: heading collision on ${s.code}`);
    headings.add(s.code);
  }
  const linked = c.topics.filter((s) => topicsByStandard.has(s.key)).length;

  const standardBlock = (s) => {
    const data = s.data ?? {};
    const out = [`### ${s.code}`, ''];
    if (data.title && data.title !== s.code) out.push(`**${mdStrict(data.title)}**`, '');
    for (const f of PROSE_FIELDS) {
      if (typeof data[f] !== 'string' || !data[f]) continue;
      out.push(f === 'description' ? md(data[f]) : `*${camelToLabel(f)}:* ${md(data[f])}`, '');
    }
    const meta = Object.entries(data)
      .filter(([k, v]) => !['title', 'standardCode', field, ...PROSE_FIELDS].includes(k) && v !== null && v !== '')
      .map(([k, v]) => `${camelToLabel(k)}: ${mdStrict(typeof v === 'string' ? v : JSON.stringify(v))}`);
    if (meta.length) out.push(`*${meta.join(' · ')}*`, '');
    const tops = (topicsByStandard.get(s.key) ?? []).sort(by(({ display }) => lower(display)));
    if (tops.length) out.push(`Topics: ${tops.map((n) => link(n)).join(', ')}`, '');
    return out;
  };

  const body = [
    frontmatter({
      slug: c.slug,
      country: c.country,
      version: c.version,
      text_included: c.textIncluded,
      standard_count: c.topics.length,
      linked_standard_count: linked,
      tags: ['hub/curriculum'],
    }),
    '',
    `**${mdStrict(c.name)}** · ${md(c.country)} · version ${md(c.version)}`,
    '',
    `${plural(c.topics.length, 'standard')}, ${linked.toLocaleString('en-US')} linked to topics. Source: \`${c.sourceUrl}\``,
    '',
    `> [!note] License`,
    // the dataset's license strings point at PROVENANCE.md, which is the Provenance note here
    `> ${md(c.license).replace(/PROVENANCE\.md/g, link(provenanceNote))}`,
    '',
    ...groupNames.flatMap((g) => [`## ${md(g)}`, '', ...groups.get(g).flatMap(standardBlock)]),
  ];
  emit(c.path, body.join('\n'));
}

// provenance: the repository's PROVENANCE.md, with its README link re-pointed
emit(
  provenanceNote.path,
  readFileSync(resolve(ROOT, 'PROVENANCE.md'), 'utf8').replace(
    /\[README\]\(README\.md#license\)/g,
    link(homeNote, 'README', 'License'),
  ),
);

// home
const counts = manifest.counts;
const renamedExample = [...topicById.values()].find((n) => n.display !== n.t.name && n.display.endsWith(`(${n.t.domain})`));
const hard = deps.filter((d) => d.strength === 'hard').length;
emit(
  homeNote.path,
  [
    frontmatter({ dataset: manifest.dataset, taxonomy_version: manifest.taxonomyVersion, exported: manifest.generatedAt, tags: ['hub/home'] }),
    '',
    `An open, structured taxonomy of **what children learn** across the primary/elementary years — ${plural(topics.length, 'micro-topic')} wired into a prerequisite graph and aligned to curriculum standards. Produced by [Marble](https://withmarble.com).`,
    '',
    '> [!info] Generated vault',
    `> Built by \`scripts/build-obsidian.mjs\` from the JSON in \`data/\` (taxonomy ${manifest.taxonomyVersion}, exported ${manifest.generatedAt.slice(0, 10)}). Regenerating replaces \`Topics/\`, \`Domains/\`, \`Subjects/\`, \`Curricula/\` and the notes at the vault root, so keep your own notes elsewhere.`,
    '',
    '## At a glance',
    '',
    `- ${plural(topics.length, 'topic')} in ${plural(subjects.size, 'subject')} and ${plural(domains.size, 'domain')}`,
    `- ${plural(deps.length, 'prerequisite link')} (${hard.toLocaleString('en-US')} hard, ${(deps.length - hard).toLocaleString('en-US')} soft)`,
    `- ${plural(curricula.length, 'curriculum', 'curricula')} with ${plural(counts.curriculumStandards, 'standard')}; ${plural(counts.topicStandardLinks, 'topic↔standard link')}`,
    `- ${plural(clusters.length, 'domain summary', 'domain summaries')}`,
    '',
    '## Explore',
    '',
    '- **[[Topics.base|Topic table]]** — every topic as a sortable, filterable table (Bases core plugin, Obsidian 1.9+). Views: all topics, by subject, by starting age, starting points.',
    '- **Graph view** — preset to show only topic notes, coloured by subject (legend below). Each line is a prerequisite link. Open a topic and run *Open local graph* to see its neighbourhood.',
    '- **Topic notes** (`Topics/<Subject>/<Domain>/`) — description, mastery evidence, assessment prompt, prerequisites and unlocks with the reason for each link, and aligned standards.',
    '- **Search** by property, e.g. `[subject:Science] [age_start:7]`, `[prerequisite_count:0]`, or tag, e.g. `tag:#type/procedural`.',
    '',
    '### Subjects',
    '',
    ...[...subjects.values()].map((s) => `- ${link(s)} · ${plural(subjectCounts.get(s.name), 'topic')} · graph colour \`${s.color}\``),
    '',
    '### Curricula',
    '',
    ...curriculumNotes.map(
      (c) => `- ${link(c)} · ${plural(c.topics.length, 'standard')}${c.textIncluded ? '' : ' · codes only'}`,
    ),
    '',
    '## Note names',
    '',
    `Note names are topic names with characters that file systems or links reject removed (\`:\` becomes \` - \`; \`?\`, \`/\` and similar are dropped or replaced); the original name is kept as an alias. Where several topics share a name, the domain is appended${renamedExample ? ` — e.g. ${link(renamedExample)}` : ''} — then the age range, then the topic id if still needed.`,
    '',
    'In assessment prompts the dataset\'s `{{name}}` placeholder (the child\'s name) is replaced with "your child".',
    '',
    '## License',
    '',
    'Multi-licensed — read before reusing or redistributing:',
    '',
    '- **The database** (collection, structure, IDs, topic↔topic and topic↔standard relationships): [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/).',
    '- **Marble-authored text** (topic names, descriptions, evidence, assessment prompts, dependency reasons, domain summaries): [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/).',
    `- **Curriculum standards** (the notes in \`Curricula/\`): each under its own upstream license — see ${link(provenanceNote)}.`,
    '',
    'Attribution:',
    '',
    '> Marble Skill Taxonomy (v1) · © Generative Spark, Inc. (Marble) · https://withmarble.com · licensed under ODbL 1.0 (database) and CC BY-SA 4.0 (content).',
  ].join('\n'),
);

// Bases table over the topic notes
const topicColumns = ['file.name', 'note.subject', 'note.domain', 'note.age_start', 'note.age_end', 'note.type', 'note.prerequisite_count', 'note.unlock_count', 'formula.centrality_rounded'];
const view = (name, extra, columns = topicColumns) => [
  '  - type: table',
  `    name: ${y(name)}`,
  ...extra,
  '    order:',
  ...columns.map((c) => `      - ${c}`),
];
const groupByLines = (prop) => ['    groupBy:', `      property: ${prop}`, '      direction: ASC'];
emit(
  'Topics.base',
  [
    '# Generated by scripts/build-obsidian.mjs — regenerating overwrites this file.',
    'filters:',
    '  and:',
    `    - 'file.ext == "md"'`,
    `    - 'file.path.startsWith("Topics/")'`,
    'formulas:',
    `  centrality_rounded: 'centrality.round(3)'`,
    'properties:',
    '  file.name:',
    '    displayName: Topic',
    '  subject:',
    '    displayName: Subject',
    '  domain:',
    '    displayName: Domain',
    '  age_start:',
    '    displayName: From age',
    '  age_end:',
    '    displayName: To age',
    '  type:',
    '    displayName: Type',
    '  prerequisite_count:',
    '    displayName: Prerequisites',
    '  unlock_count:',
    '    displayName: Unlocks',
    '  formula.centrality_rounded:',
    '    displayName: Centrality',
    'views:',
    ...view('All topics', []),
    ...view('By subject', groupByLines('note.subject'), topicColumns.filter((c) => c !== 'note.subject')),
    ...view('By starting age', groupByLines('note.age_start')),
    ...view(
      'Starting points (no prerequisites)',
      [`    filters: 'prerequisite_count == 0'`, ...groupByLines('note.subject')],
      topicColumns.filter((c) => c !== 'note.subject' && c !== 'note.prerequisite_count'),
    ),
  ].join('\n'),
);

// Obsidian config: graph preset + property types
const rgb = (hex) => parseInt(hex.slice(1), 16);
emit(
  '.obsidian/graph.json',
  JSON.stringify(
    {
      'collapse-filter': false,
      search: 'path:Topics/',
      showTags: false,
      showAttachments: false,
      hideUnresolved: true,
      showOrphans: true,
      'collapse-color-groups': false,
      colorGroups: [...subjects.values()].map((s) => ({
        query: `path:"Topics/${s.folder}/"`,
        color: { a: 1, rgb: rgb(s.color) },
      })),
      'collapse-display': true,
      showArrow: false,
      textFadeMultiplier: -1,
      nodeSizeMultiplier: 1,
      lineSizeMultiplier: 0.5,
      'collapse-forces': true,
      centerStrength: 0.5,
      repelStrength: 12,
      linkStrength: 1,
      linkDistance: 120,
      scale: 0.3,
      close: true,
    },
    null,
    2,
  ),
);
emit(
  '.obsidian/types.json',
  JSON.stringify(
    {
      types: {
        aliases: 'aliases',
        tags: 'tags',
        id: 'text',
        subject: 'text',
        domain: 'text',
        type: 'text',
        age_start: 'number',
        age_end: 'number',
        centrality: 'number',
        prerequisite_count: 'number',
        unlock_count: 'number',
        topic_count: 'number',
        standards: 'multitext',
        slug: 'text',
        country: 'text',
        version: 'text',
        text_included: 'checkbox',
        standard_count: 'number',
        linked_standard_count: 'number',
        dataset: 'text',
        taxonomy_version: 'text',
        exported: 'text',
      },
    },
    null,
    2,
  ),
);
emit(
  '.gitignore',
  [
    '# Obsidian writes per-user state into .obsidian/; only the shipped presets are tracked.',
    '.obsidian/*',
    '!.obsidian/graph.json',
    '!.obsidian/types.json',
    '.trash/',
  ].join('\n'),
);

// --- write -------------------------------------------------------------------------------
// Replace the generated folders wholesale so renamed or removed topics leave no
// stale notes behind. Anything else in the vault (e.g. .obsidian/workspace.json)
// is left alone.
for (const dir of ['Topics', 'Domains', 'Subjects', 'Curricula']) {
  rmSync(resolve(VAULT, dir), { recursive: true, force: true });
}
for (const [path, content] of [...files].sort(by(([p]) => p))) {
  const abs = resolve(VAULT, path);
  mkdirSync(dirname(abs), { recursive: true });
  writeFileSync(abs, content);
}

const kinds = groupBy([...files.keys()], (p) => p.split('/')[0]);
console.log(
  `obsidian/: ${files.size} files — ${[...kinds].map(([k, v]) => `${k} ${v.length}`).join(', ')}`,
);
