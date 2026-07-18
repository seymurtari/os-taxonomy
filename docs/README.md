# Knowledge-graph explorer

A self-contained interactive map of the Marble Skill Taxonomy: **1,590
micro-topics** arranged radially — age radiates outward from the core (4 at
the centre, 15 at the rim), the eight subjects form sectors, their 54 domains
form wedges, and each of the **3,221 prerequisite links** is drawn as a thread.

## Run it

Any static file server works — there is no build step and no dependency:

```bash
npx serve docs        # or: python3 -m http.server -d docs
```

…or enable **GitHub Pages** for the repository (Settings → Pages → deploy from
branch → `/docs`) and it is live at your Pages URL. Opening `docs/index.html`
directly from disk also works.

## What it does

- **Trace prerequisites** — click any topic: its full ancestry (everything a
  learner must master first, solid dots) and everything it unlocks (hollow
  dots) light up while the rest dims. The detail panel lists direct
  prerequisites with the dataset's `hard`/`soft` strength and one-line reasons,
  plus a topologically sorted *learning path* through all ancestors.
- **Search** all topics (`/` focuses the box); deep-link any topic via
  `#mt_…` in the URL.
- **Filter** by subject (legend chips), age range, and link strength.
- **Browse index** — the whole taxonomy as a text list, grouped
  subject → domain, as the accessible alternative to the canvas.
- **Both themes** — follows your OS light/dark preference; toggle with ◐.

## Files

| File | What it is |
|---|---|
| `index.html` | The explorer — all markup, styles, and rendering code. |
| `graph-data.js` | Generated layout + topic data. **Do not edit by hand.** |

Regenerate `graph-data.js` after any change to `data/`:

```bash
node scripts/build-graph.mjs
```

The layout is deterministic (seeded by topic id), so regenerating without a
data change is a no-op diff.

## Licensing

The explorer renders the dataset unchanged; all dataset licensing applies —
ODbL 1.0 (database), CC BY-SA 4.0 (Marble-authored content), and per-source
upstream terms for curriculum standards (codes only for encumbered sources).
See the repository [README](../README.md#license) and
[PROVENANCE.md](../PROVENANCE.md). Attribution and required upstream notices
are reproduced in the explorer's **notices** panel.
