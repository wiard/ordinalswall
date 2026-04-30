# OrdinalsWall — Design

## Doel en filosofie

OrdinalsWall is a static, inspectable public wall for what the PACT parser currently sees on chain. It is not a dashboard, not a product shell, and not a protocol explainer in disguise. Its job is narrower and more honest: show what the parser accepts as active PACT v1, show what it recognizes as historical predecessor material, and expose enough raw data that a reader can verify those claims independently.

This aligns with the PACT v1 specification in three distinct ways:

- the **Current** layer reflects the active object model in spec sections on object types and envelope form;
- the **Historical** layer reflects the spec's recognition that older on-chain schemas exist and must not be confused with active v1;
- the **Inspector** layer supports the specification's claim that verification should be possible without trusting a privileged server.

The site tells three stories:

- **Current**: what the parser currently accepts as normative PACT v1;
- **Historical**: what the parser recognizes as a real predecessor, but not as active v1;
- **Inspector**: the place where a reader can inspect the exact payload and follow it back to chain evidence.

The existing single-page OrdinalsWall text from 23 April 2026 remains part of the project. It becomes the core of the new **About** page and preserves Wiard's own voice instead of being rewritten by the generator.

## Site-structuur

The site consists of four route types:

- `/` -> **Current**
- `/historical` -> **Historical**
- `/about` -> **About**
- `/objects/<id>` -> **Inspector**

The generated output lives in `dist/` and is deployable as a plain static directory under nginx.

Planned output structure:

- `dist/index.html`
- `dist/historical.html`
- `dist/about.html`
- `dist/objects/<inscription_id>.html`
- `dist/css/style.css`
- `dist/js/inspect.js`
- optionally `dist/robots.txt`
- optionally `dist/favicon.*` if a local asset is added later

Navigation is textual and minimal on every page:

- `Current | Historical | About`

There is no separate home splash screen. The Current page is the front door.

## Behoud van bestaande inhoud

The current live text of `ordinalswall.com` is preserved integrally in the new About page.

Concretely:

- the main essay body from `/Users/wiardvasen/ordinalswall-current/index.html` is carried into `/about`;
- the two existing external links remain:
  - `https://wanderer.bitronaut.io/cycles.html`
  - `https://ordinals.com/sat/1168224522821204`
- Codex does not rewrite Wiard's prose;
- the only allowed structural changes are surrounding layout elements needed for the new site:
  - the top navigation,
  - page title and metadata,
  - optional short verification appendix below the existing essay.

This means the About page is not newly authored content. It is the existing OrdinalsWall text, reframed inside the new static site architecture.

## Data-flow

The data-flow is strictly static:

1. Wiard runs the `pact-parser` scan.
2. `parser-state.json` is updated.
3. Wiard runs `/Users/wiardvasen/ordinalswall/build.js`.
4. `build.js` reads:
   - `/Users/wiardvasen/pact-parser/parser-state.json`
   - `/Users/wiardvasen/ordinalswall-current/index.html`
5. `build.js` generates static HTML into `dist/`.
6. Wiard runs `deploy.sh` to rsync `dist/` to the VPS.

There is no runtime API, no server-side rendering, and no browser-side data fetch. The generated HTML is the final product.

## Wat per pagina zichtbaar is

### Current

Purpose:

- show active PACT v1 objects only;
- reflect the strict parser state rather than hopes about what should exist.

Visible content:

- namespaces
- worlds
- avatars
- transitions

For each object:

- human-readable name when available
- object type
- block or timestamp if derivable
- namespace/world/avatar context when applicable
- link to its Inspector page

If Current is empty, the page says so plainly and briefly. It also points readers to Historical as the visible record of predecessor material already on chain.

### Historical

Purpose:

- show predecessor objects that are recognizable and meaningful, but not active PACT v1.

Visible content:

- grouped by `sub_type`
  - `historical-constitution`
  - `historical-flat`
  - `historical-machine-centric` when it appears in future scans

For each object:

- derived display name
- block
- subtype
- reason
- link to Inspector

At the top of the page:

- a short note that these are historical predecessors of the active protocol;
- a reference to the relevant spec treatment of predecessor schemas.

### About

Purpose:

- preserve the existing public explanation in Wiard's own words;
- provide context without turning the page into a marketing layer.

Visible content:

- the existing essay from the live 23 April 2026 page;
- the two current external links;
- optionally, below the preserved essay:
  - a short `Verify yourself` section,
  - link to the PACT spec PDF,
  - link to the parser repository or local public repo path once confirmed for publication.

The preserved essay remains the main body. Any generated supplement must be clearly secondary.

### Inspector

Purpose:

- expose one object at a time in a way that is independently checkable.

Visible content per object:

- category: Current or Historical
- object name
- inscription id
- txid
- block
- sat, if available
- date, if derivable
- subtype and reason, if historical
- full raw JSON body inside a visible `<pre>` block
- link to `https://ordinals.com/inscription/<id>`
- link to `https://mempool.space/tx/<txid>`
- return link back to the page of origin

Inspector pages are generated for:

- accepted objects
- historical objects

Rejected objects do not receive per-object pages.

## Styling-richting

The styling follows the tone of the current live site rather than inventing a new brand.

Core direction:

- monospace typography
- black and white base
- one restrained neutral accent, such as dark gray or ink blue
- no icons
- no motion
- no parallax or scroll effects
- no marketing blocks
- no logo wall

Continuity with the current site matters. The About page may preserve the exact visual rhythm of the current live version as closely as practical:

- same or near-identical font stack
- similar spacing
- similar header weight
- similar horizontal rule treatment

The other pages may extend that language into a more tabular inspection style, but should still feel like the same project.

## Aansluiting op de spec

The site architecture maps directly onto the PACT v1 specification:

- **Current** supports the spec sections on object types and envelope form by showing only objects that satisfy the active uppercase `PACT` v1 model.
- **Historical** supports the parts of the spec that recognize historical predecessors and explicitly warn against confusing them with active v1.
- **Inspector** supports the verification section by making raw payloads and chain links visible enough for independent checking.
- **About** points back to the spec PDF itself and preserves the conceptual motivation already published.

This keeps the site aligned with the specification without turning the wall into a copy of the specification.

## Wat er niet komt

Explicit exclusions for this version:

- no search
- no login
- no API
- no comment system
- no social icons
- no analytics
- no JavaScript framework
- no bundler requirement
- no dynamic data loading
- no rejected-object detail pages
- no speculative reconciliation of pending objects into Current

The wall remains a static generated artifact.

## Aandachtspunten

- JavaScript is optional and minimal. If used, it is only for a small convenience interaction around raw payload display in Inspector pages. The page must still work fully without JavaScript.
- Each generated page should have a clean `<head>`:
  - title
  - description
  - viewport
  - no tracking scripts
- Suggested titles:
  - `OrdinalsWall - Current`
  - `OrdinalsWall - Historical`
  - `OrdinalsWall - About`
  - `OrdinalsWall - <object label>`
- Rejected data is shown only as aggregate counts on About or a small summary block, never as a searchable wall.
- Because the current parser state has:
  - `0` accepted namespaces,
  - `0` accepted worlds,
  - `0` accepted avatars,
  - `0` accepted transitions,
  - `16` historical objects (`15` constitution, `1` flat),
  - `2` pending,
  the Current page must be designed to be empty without feeling broken.
- The generator should derive object display labels conservatively:
  - use explicit `name` if present;
  - otherwise use semantic cues from body fields such as `type`, `action`, `avatar`, `ns`, `world`;
  - otherwise fall back to the inscription id.
- The historical constitution series should read as a sequence, not as miscellaneous debris.
- The cycle 16 flat checkpoint should read as a predecessor checkpoint artifact, not as active v1.

## Open punten voor fase 3

The generator phase should answer these implementation details explicitly:

1. How object dates are derived:
   - from block height only,
   - or from an auxiliary height-to-time lookup if available.
2. How accepted objects are flattened from the parser-state hierarchy into a page list once non-empty data appears.
3. How the existing About essay is extracted safely:
   - preserve the body HTML as-is,
   - or extract only the `<main>` content and wrap it in the new layout.
4. Whether the spec PDF link on About points to a local copied PDF in `dist/` or to an existing public URL.
5. Whether `robots.txt` and favicon are introduced now or postponed until a matching local asset exists.
