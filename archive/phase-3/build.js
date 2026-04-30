#!/usr/bin/env node

import { mkdirSync, readFileSync, writeFileSync, copyFileSync, existsSync, rmSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

const ROOT = '/Users/wiardvasen/ordinalswall';
const DIST = join(ROOT, 'dist');
const OBJECTS_DIR = join(DIST, 'objects');
const CSS_DIR = join(DIST, 'css');
const JS_DIR = join(DIST, 'js');
const STATE_PATH = '/Users/wiardvasen/pact-parser/parser-state.json';
const ABOUT_SOURCE_PATH = '/Users/wiardvasen/ordinalswall-current/index.html';
const SPEC_PDF_PATH = '/Users/wiardvasen/pact-doc/pact-v1-spec.pdf';
const CACHE_PATH = join(ROOT, 'block-times-cache.json');

const MEMPOOL_BASE = 'https://mempool.space/api';

const warnings = [];

function readJson(path) {
  return JSON.parse(readFileSync(path, 'utf8'));
}

function ensureDir(path) {
  mkdirSync(path, { recursive: true });
}

function writeText(path, text) {
  ensureDir(dirname(path));
  writeFileSync(path, text, 'utf8');
}

function escapeHtml(value) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

function titleCaseFromSubtype(subType) {
  return String(subType)
    .replace(/^historical-/, '')
    .split('-')
    .map(part => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

function formatIsoDate(ts) {
  if (!ts) return null;
  try {
    return new Date(ts * 1000).toISOString().slice(0, 10);
  } catch {
    return null;
  }
}

function txidFromInscriptionId(inscriptionId) {
  return inscriptionId.replace(/i\d+$/, '');
}

function prettyJson(obj) {
  return JSON.stringify(obj, null, 2);
}

function ordinal(n) {
  const s = ['th', 'st', 'nd', 'rd'];
  const v = n % 100;
  return `${n}${s[(v - 20) % 10] || s[v] || s[0]}`;
}

async function loadBlockTimes(heights) {
  const cache = existsSync(CACHE_PATH) ? readJson(CACHE_PATH) : {};
  const uniqueHeights = [...new Set(heights.filter(Number.isInteger))].sort((a, b) => a - b);

  for (const height of uniqueHeights) {
    if (cache[String(height)]) continue;
    try {
      const hashRes = await fetch(`${MEMPOOL_BASE}/block-height/${height}`);
      if (!hashRes.ok) throw new Error(`hash lookup ${hashRes.status}`);
      const hash = (await hashRes.text()).trim();
      const blockRes = await fetch(`${MEMPOOL_BASE}/block/${hash}`);
      if (!blockRes.ok) throw new Error(`block lookup ${blockRes.status}`);
      const block = await blockRes.json();
      cache[String(height)] = {
        height,
        hash,
        timestamp: block.timestamp,
        iso_date: formatIsoDate(block.timestamp)
      };
    } catch (err) {
      warnings.push(`block ${height}: no mempool date lookup (${err.message})`);
    }
  }

  writeText(CACHE_PATH, JSON.stringify(cache, null, 2) + '\n');
  return cache;
}

function navHtml(active) {
  const items = [
    ['Current', '/index.html', active === 'current'],
    ['Historical', '/historical.html', active === 'historical'],
    ['About', '/about.html', active === 'about']
  ];
  return `
<nav class="top-nav" aria-label="Primary">
  ${items.map(([label, href, isActive]) => `<a href="${href}"${isActive ? ' aria-current="page"' : ''}>${label}</a>`).join('<span class="nav-sep">|</span>')}
</nav>`;
}

function pageShell({ title, activeNav, intro, content, extraHead = '', script = '', bodyClass = '' }) {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <meta name="description" content="OrdinalsWall shows what the PACT parser currently accepts, recognizes historically, and rejects in aggregate.">
  <title>${escapeHtml(title)}</title>
  <link rel="stylesheet" href="/css/style.css">
  ${extraHead}
</head>
<body class="${bodyClass}">
  ${navHtml(activeNav)}
  <main class="page-shell">
    ${intro || ''}
    ${content}
  </main>
  ${script ? `<script src="${script}" defer></script>` : ''}
</body>
</html>
`;
}

function inspectorShell({ title, category, backHref, backLabel, content }) {
  return pageShell({
    title,
    activeNav: category === 'historical' ? 'historical' : 'current',
    intro: `
      <header class="page-header">
        <div class="eyebrow">OrdinalsWall Inspector</div>
        <h1>${escapeHtml(title)}</h1>
        <p class="lede">Category: ${escapeHtml(category)}</p>
        <p class="back-link"><a href="${backHref}">&larr; Back to ${escapeHtml(backLabel)}</a></p>
      </header>
    `,
    content,
    script: '/js/inspect.js'
  });
}

function deriveHistoricalName(item) {
  const body = item.body || {};
  if (body.type === 'NAMESPACE' && body.ns) return `Namespace ${body.ns}`;
  if (body.type === 'WORLD' && body.ns && body.world) return `World ${body.ns}/${body.world}`;
  if (body.type === 'TRANSITION' && body.action === 'ARTICLE' && body.data?.number) {
    return `Open-field Article ${body.data.number}`;
  }
  if (body.type === 'TRANSITION' && body.action) {
    return `${body.action} in ${body.world || body.ns || 'historical context'}`;
  }
  if (body.op && body.cycle) {
    return `Cycle ${body.cycle} ${String(body.op).toUpperCase()}`;
  }
  if (body.type) return body.type;
  return item.inscription_id;
}

function flattenAccepted(state) {
  const accepted = [];

  for (const ns of Object.values(state.namespaces || {})) {
    accepted.push({
      category: 'accepted',
      objectType: 'NAMESPACE',
      id: `${ns.inscription_id || ns.name || 'namespace'}`,
      displayName: ns.name || ns.ns || 'Unnamed namespace',
      block: ns.block ?? ns.position?.block ?? null,
      sat: ns.sat ?? null,
      inscription_id: ns.inscription_id || null,
      body: ns,
      txid: ns.inscription_id ? txidFromInscriptionId(ns.inscription_id) : null
    });
  }

  for (const world of Object.values(state.worlds || {})) {
    accepted.push({
      category: 'accepted',
      objectType: 'WORLD',
      id: `${world.inscription_id || `${world.ns}/${world.name}`}`,
      displayName: world.name ? `World ${world.ns}/${world.name}` : `World ${world.ns || 'unknown'}`,
      block: world.block ?? world.position?.block ?? null,
      sat: world.sat ?? null,
      inscription_id: world.inscription_id || null,
      body: world,
      txid: world.inscription_id ? txidFromInscriptionId(world.inscription_id) : null
    });
  }

  for (const avatar of Object.values(state.avatars || {})) {
    accepted.push({
      category: 'accepted',
      objectType: 'AVATAR',
      id: `${avatar.inscription_id || `${avatar.ns}/${avatar.world}/${avatar.name}`}`,
      displayName: avatar.name || 'Unnamed avatar',
      block: avatar.block ?? avatar.position?.block ?? null,
      sat: avatar.sat ?? avatar.data?.sat ?? null,
      inscription_id: avatar.inscription_id || null,
      body: avatar,
      txid: avatar.inscription_id ? txidFromInscriptionId(avatar.inscription_id) : null
    });
  }

  for (const transition of state.transitions || []) {
    accepted.push({
      category: 'accepted',
      objectType: 'TRANSITION',
      id: `${transition.inscription_id || `${transition.ns}/${transition.world}/${transition.avatar}/${transition.action}`}`,
      displayName: transition.action ? `${transition.avatar || 'Unknown avatar'} · ${transition.action}` : 'Unnamed transition',
      block: transition.block ?? transition.position?.block ?? null,
      sat: transition.sat ?? null,
      inscription_id: transition.inscription_id || null,
      body: transition,
      txid: transition.inscription_id ? txidFromInscriptionId(transition.inscription_id) : null
    });
  }

  return accepted.sort((a, b) => (a.block || 0) - (b.block || 0));
}

function aggregateRejected(rejected) {
  const counts = {};
  for (const item of rejected || []) {
    counts[item.reason] = (counts[item.reason] || 0) + 1;
  }
  return Object.entries(counts).sort((a, b) => b[1] - a[1]);
}

function blockLine(block, cacheEntry) {
  if (!Number.isInteger(block)) return 'unknown block';
  if (cacheEntry?.iso_date) return `block ${block} · ${cacheEntry.iso_date}`;
  return `block ${block}`;
}

function renderRecordMeta(item, cache) {
  const cacheEntry = Number.isInteger(item.block) ? cache[String(item.block)] : null;
  return `
    <div class="meta-grid">
      <div><span class="meta-key">inscription</span><span class="meta-value mono">${escapeHtml(item.inscription_id || 'unknown')}</span></div>
      <div><span class="meta-key">block</span><span class="meta-value">${escapeHtml(blockLine(item.block, cacheEntry))}</span></div>
      <div><span class="meta-key">sat</span><span class="meta-value mono">${escapeHtml(item.sat ?? 'unknown')}</span></div>
      <div><span class="meta-key">txid</span><span class="meta-value mono">${escapeHtml(item.txid || (item.inscription_id ? txidFromInscriptionId(item.inscription_id) : 'unknown'))}</span></div>
    </div>
  `;
}

function renderHistoricalList(historical, cache) {
  const groups = new Map();
  for (const item of historical) {
    if (!groups.has(item.sub_type)) groups.set(item.sub_type, []);
    groups.get(item.sub_type).push(item);
  }

  const order = ['historical-constitution', 'historical-flat', 'historical-machine-centric'];
  const sections = [];
  for (const subType of order) {
    const items = groups.get(subType);
    if (!items || items.length === 0) continue;
    sections.push(`
      <section class="category-group">
        <h2>${escapeHtml(titleCaseFromSubtype(subType))} <span class="count">(${items.length})</span></h2>
        <div class="record-list">
          ${items.map(item => {
            const title = deriveHistoricalName(item);
            const blockInfo = blockLine(item.block, cache[String(item.block)]);
            return `
              <article class="record-card">
                <div class="record-header">
                  <h3><a href="/objects/${item.inscription_id}.html">${escapeHtml(title)}</a></h3>
                  <div class="record-type">${escapeHtml(item.sub_type)}</div>
                </div>
                <p class="record-summary">${escapeHtml(blockInfo)} · ${escapeHtml(item.reason)}</p>
                <p class="record-summary mono">${escapeHtml(item.inscription_id)}</p>
              </article>
            `;
          }).join('')}
        </div>
      </section>
    `);
  }
  return sections.join('\n');
}

function renderCurrentList(accepted, pending, cache) {
  if (accepted.length === 0) {
    return `
      <section class="empty-state">
        <h2>No active PACT v1 objects yet</h2>
        <p>The current parser state contains no accepted namespaces, worlds, avatars, or transitions in this scanned range.</p>
        <p>The historical tab shows what is already visible on chain as predecessor material. The parser also sees ${pending.length} pending object(s) that are not yet admitted into active state.</p>
      </section>
    `;
  }

  return `
    <section class="category-group">
      <h2>Accepted objects <span class="count">(${accepted.length})</span></h2>
      <div class="record-list">
        ${accepted.map(item => `
          <article class="record-card">
            <div class="record-header">
              <h3><a href="/objects/${item.inscription_id}.html">${escapeHtml(item.displayName)}</a></h3>
              <div class="record-type">${escapeHtml(item.objectType)}</div>
            </div>
            <p class="record-summary">${escapeHtml(blockLine(item.block, cache[String(item.block)]))}</p>
            <p class="record-summary mono">${escapeHtml(item.inscription_id || item.id)}</p>
          </article>
        `).join('')}
      </div>
    </section>
  `;
}

function renderRejectedAggregates(entries) {
  return `
    <ul class="aggregate-list">
      ${entries.map(([reason, count]) => `<li><span class="label mono">${escapeHtml(reason)}</span><span>${count}</span></li>`).join('')}
    </ul>
  `;
}

function renderVerifyYourself() {
  const commands = [
    'node /Users/wiardvasen/pact-parser/tests/test-pact-decoder.js',
    'node /Users/wiardvasen/pact-parser/tests/test-historical-predecessors.js',
    'node /Users/wiardvasen/pact-parser/bin/scan-pact.js --start 945934 --end 946842 --out /Users/wiardvasen/pact-parser/parser-state.json'
  ];
  return `
    <section class="verify-yourself">
      <h2>Verify yourself</h2>
      <p>These local commands reproduce the parser view that generated this wall.</p>
      <pre>${escapeHtml(commands.join('\n'))}</pre>
      <p><a href="/pact-v1-spec.pdf">Read the PACT v1 specification (PDF)</a></p>
    </section>
  `;
}

function extractAboutSource(html) {
  const match = html.match(/<main\b[^>]*>[\s\S]*?<\/main>/i);
  if (!match) throw new Error('Could not extract <main> from current OrdinalsWall source');
  return match[0];
}

function buildAboutPage(sourceHtml, aggregates) {
  const headMatch = sourceHtml.match(/<style>[\s\S]*?<\/style>/i);
  const existingStyle = headMatch ? headMatch[0] : '';
  const mainHtml = extractAboutSource(sourceHtml);
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <meta name="description" content="OrdinalsWall explains the public scratchpad behind PACT and Wanderer.">
  <title>OrdinalsWall - About</title>
  ${existingStyle}
  <style>
    .top-nav {
      max-width: 720px;
      margin: 0 auto;
      padding: 24px 24px 0 24px;
      font-family: "SF Mono", "Menlo", "Consolas", "Courier New", monospace;
      font-size: 12px;
      letter-spacing: 0.04em;
      text-transform: uppercase;
    }
    .top-nav a { color: #000; text-decoration: underline; text-underline-offset: 3px; }
    .top-nav a[aria-current="page"] { text-decoration: none; font-weight: 700; }
    .nav-sep { color: #666; margin: 0 8px; }
    .about-supplement {
      max-width: 720px;
      margin: 0 auto 120px auto;
      padding: 0 24px;
      font-family: "SF Mono", "Menlo", "Consolas", "Courier New", monospace;
      color: #000;
      background: #fff;
    }
    .about-supplement h2 {
      font-size: 14px;
      font-weight: 700;
      margin: 0 0 16px 0;
      letter-spacing: 0.04em;
      text-transform: uppercase;
    }
    .about-supplement pre {
      overflow-x: auto;
      border: 1px solid #000;
      padding: 16px;
      margin: 0 0 24px 0;
      font-size: 12px;
      line-height: 1.5;
    }
    .about-supplement .aggregate-list {
      list-style: none;
      padding: 0;
      margin: 0 0 24px 0;
    }
    .about-supplement .aggregate-list li {
      display: flex;
      justify-content: space-between;
      gap: 16px;
      padding: 6px 0;
      border-bottom: 1px solid #eee;
    }
    .about-supplement .label { min-width: 180px; color: #666; display: inline-block; }
    .about-supplement .mono { font-family: inherit; }
  </style>
</head>
<body>
  ${navHtml('about')}
  ${mainHtml}
  <div class="about-supplement">
    <hr>
    ${renderVerifyYourself()}
    <section>
      <h2>Parser aggregates</h2>
      <p>Accepted objects: ${aggregates.acceptedCount}. Historical objects: ${aggregates.historicalCount}. Pending objects: ${aggregates.pendingCount}.</p>
      <h2>Historical by subtype</h2>
      ${renderRejectedAggregates(aggregates.historicalEntries)}
      <h2>Rejected sample by reason</h2>
      ${renderRejectedAggregates(aggregates.rejectedEntries)}
    </section>
  </div>
</body>
</html>
`;
}

function buildCurrentPage(accepted, pending, cache) {
  return pageShell({
    title: 'OrdinalsWall - Current',
    activeNav: 'current',
    intro: `
      <header class="page-header">
        <div class="eyebrow">OrdinalsWall</div>
        <h1>Current</h1>
        <p class="lede">Accepted PACT v1 objects only. This page reflects the strict active envelope and object rules.</p>
      </header>
    `,
    content: renderCurrentList(accepted, pending, cache)
  });
}

function buildHistoricalPage(historical, cache) {
  return pageShell({
    title: 'OrdinalsWall - Historical',
    activeNav: 'historical',
    intro: `
      <header class="page-header">
        <div class="eyebrow">OrdinalsWall</div>
        <h1>Historical</h1>
        <p class="lede">Recognized predecessors of the active PACT v1 protocol. These objects are visible and meaningful, but they are not admitted into the live v1 state tree.</p>
      </header>
    `,
    content: renderHistoricalList(historical, cache)
  });
}

function buildInspectorPage(item, cache) {
  const cacheEntry = Number.isInteger(item.block) ? cache[String(item.block)] : null;
  const title = item.category === 'historical' ? deriveHistoricalName(item) : item.displayName;
  const txid = item.txid || txidFromInscriptionId(item.inscription_id);
  const categoryLabel = item.category === 'historical' ? 'Historical' : 'Current';
  const extraMeta = item.category === 'historical'
    ? `<div><span class="meta-key">subtype</span><span class="meta-value">${escapeHtml(item.sub_type)}</span></div>
       <div><span class="meta-key">reason</span><span class="meta-value">${escapeHtml(item.reason)}</span></div>`
    : `<div><span class="meta-key">type</span><span class="meta-value">${escapeHtml(item.objectType)}</span></div>`;

  const content = `
    <section class="inspector-card">
      <div class="record-header">
        <h2>${escapeHtml(title)}</h2>
        <div class="record-type">${escapeHtml(categoryLabel)}</div>
      </div>
      <div class="meta-grid">
        <div><span class="meta-key">inscription</span><span class="meta-value mono">${escapeHtml(item.inscription_id)}</span></div>
        <div><span class="meta-key">block</span><span class="meta-value">${escapeHtml(blockLine(item.block, cacheEntry))}</span></div>
        <div><span class="meta-key">sat</span><span class="meta-value mono">${escapeHtml(item.sat ?? 'unknown')}</span></div>
        <div><span class="meta-key">txid</span><span class="meta-value mono">${escapeHtml(txid)}</span></div>
        ${extraMeta}
      </div>
      <p class="link-row">
        <a href="https://ordinals.com/inscription/${item.inscription_id}">ordinals.com inscription</a>
        <span class="nav-sep">|</span>
        <a href="https://mempool.space/tx/${txid}">mempool.space tx</a>
      </p>
      <div class="raw-panel">
        <button type="button" class="toggle-raw" data-target="raw-payload">Toggle raw payload</button>
        <pre id="raw-payload">${escapeHtml(prettyJson(item.body))}</pre>
      </div>
    </section>
  `;

  return inspectorShell({
    title,
    category: item.category === 'historical' ? 'historical' : 'current',
    backHref: item.category === 'historical' ? '/historical.html' : '/index.html',
    backLabel: item.category === 'historical' ? 'Historical' : 'Current',
    content
  });
}

function buildStyleCss() {
  return `* { box-sizing: border-box; }
html, body {
  margin: 0;
  padding: 0;
  background: #ffffff;
  color: #111111;
  font-family: "SF Mono", "Menlo", "Consolas", "Courier New", monospace;
  font-size: 14px;
  line-height: 1.6;
}
a {
  color: #16243f;
  text-decoration: underline;
  text-underline-offset: 3px;
}
a:hover { text-decoration: none; }
.top-nav {
  max-width: 960px;
  margin: 0 auto;
  padding: 24px 24px 0 24px;
  font-size: 12px;
  letter-spacing: 0.04em;
  text-transform: uppercase;
}
.top-nav a[aria-current="page"] {
  text-decoration: none;
  font-weight: 700;
  color: #000;
}
.nav-sep {
  display: inline-block;
  margin: 0 8px;
  color: #666;
}
.page-shell {
  max-width: 960px;
  margin: 0 auto;
  padding: 36px 24px 120px 24px;
}
.page-header {
  margin-bottom: 36px;
  border-bottom: 1px solid #000;
  padding-bottom: 20px;
}
.eyebrow {
  font-size: 12px;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  margin-bottom: 12px;
}
h1 {
  font-size: 32px;
  line-height: 1.2;
  margin: 0 0 12px 0;
  letter-spacing: -0.02em;
}
h2 {
  font-size: 16px;
  margin: 0 0 16px 0;
}
h3 {
  font-size: 16px;
  margin: 0;
}
.lede {
  max-width: 720px;
  margin: 0;
}
.category-group + .category-group {
  margin-top: 48px;
}
.count {
  color: #666;
  font-weight: 400;
}
.record-list {
  display: grid;
  gap: 16px;
}
.record-card, .inspector-card, .empty-state {
  border: 1px solid #000;
  padding: 18px;
}
.record-header {
  display: flex;
  justify-content: space-between;
  gap: 16px;
  align-items: baseline;
}
.record-type {
  color: #666;
  font-size: 12px;
  text-transform: uppercase;
  letter-spacing: 0.04em;
}
.record-summary {
  margin: 8px 0 0 0;
  color: #333;
}
.mono {
  font-family: inherit;
  word-break: break-all;
}
.meta-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
  gap: 12px 16px;
  margin: 20px 0;
}
.meta-key {
  display: block;
  color: #666;
  font-size: 12px;
  text-transform: uppercase;
  margin-bottom: 4px;
}
.meta-value {
  display: block;
}
.link-row, .back-link {
  margin: 16px 0 0 0;
}
.raw-panel {
  margin-top: 24px;
}
.toggle-raw {
  appearance: none;
  border: 1px solid #000;
  background: #fff;
  color: #000;
  padding: 8px 12px;
  cursor: pointer;
  font: inherit;
  margin-bottom: 12px;
}
pre {
  overflow-x: auto;
  border: 1px solid #d8d8d8;
  padding: 16px;
  margin: 0;
  background: #fafafa;
  white-space: pre-wrap;
  word-break: break-word;
}
.pre-hidden {
  display: none;
}
.aggregate-list {
  list-style: none;
  padding: 0;
  margin: 0;
}
.aggregate-list li {
  display: flex;
  justify-content: space-between;
  gap: 16px;
  padding: 6px 0;
  border-bottom: 1px solid #eee;
}
.label {
  min-width: 180px;
  color: #666;
}
@media (max-width: 720px) {
  .record-header {
    flex-direction: column;
    align-items: flex-start;
  }
  .top-nav, .page-shell {
    padding-left: 16px;
    padding-right: 16px;
  }
}`;
}

function buildInspectJs() {
  return `document.addEventListener('DOMContentLoaded', () => {
  for (const button of document.querySelectorAll('.toggle-raw')) {
    button.addEventListener('click', () => {
      const id = button.getAttribute('data-target');
      const target = id ? document.getElementById(id) : null;
      if (!target) return;
      target.classList.toggle('pre-hidden');
    });
  }
});
`;
}

async function main() {
  const state = readJson(STATE_PATH);
  const aboutSource = readFileSync(ABOUT_SOURCE_PATH, 'utf8');
  const accepted = flattenAccepted(state);
  const historical = [...(state.historical || [])].sort((a, b) => (a.block || 0) - (b.block || 0));
  const rejectedEntries = aggregateRejected(state.rejected || []);
  const heights = [
    ...accepted.map(item => item.block),
    ...historical.map(item => item.block)
  ];
  const blockCache = await loadBlockTimes(heights);

  rmSync(DIST, { recursive: true, force: true });
  ensureDir(DIST);
  ensureDir(OBJECTS_DIR);
  ensureDir(CSS_DIR);
  ensureDir(JS_DIR);

  writeText(join(CSS_DIR, 'style.css'), buildStyleCss());
  writeText(join(JS_DIR, 'inspect.js'), buildInspectJs());
  copyFileSync(SPEC_PDF_PATH, join(DIST, 'pact-v1-spec.pdf'));

  const historicalSubtypeEntries = Object.entries(
    historical.reduce((acc, item) => {
      acc[item.sub_type] = (acc[item.sub_type] || 0) + 1;
      return acc;
    }, {})
  ).sort((a, b) => a[0].localeCompare(b[0]));

  writeText(join(DIST, 'index.html'), buildCurrentPage(accepted, state.pending || [], blockCache));
  writeText(join(DIST, 'historical.html'), buildHistoricalPage(historical, blockCache));
  writeText(join(DIST, 'about.html'), buildAboutPage(aboutSource, {
    acceptedCount: accepted.length,
    historicalCount: historical.length,
    pendingCount: (state.pending || []).length,
    historicalEntries: historicalSubtypeEntries,
    rejectedEntries
  }));

  let objectPages = 0;
  for (const item of accepted) {
    if (!item.inscription_id) {
      warnings.push(`accepted object without inscription_id: ${item.displayName}`);
      continue;
    }
    writeText(join(OBJECTS_DIR, `${item.inscription_id}.html`), buildInspectorPage(item, blockCache));
    objectPages += 1;
  }

  for (const item of historical) {
    if (!item.inscription_id) {
      warnings.push(`historical object without inscription_id at block ${item.block}`);
      continue;
    }
    const prepared = {
      ...item,
      category: 'historical',
      txid: txidFromInscriptionId(item.inscription_id)
    };
    writeText(join(OBJECTS_DIR, `${item.inscription_id}.html`), buildInspectorPage(prepared, blockCache));
    objectPages += 1;
  }

  const summary = {
    generated_at: new Date().toISOString(),
    current_pages: 1,
    historical_pages: 1,
    about_pages: 1,
    object_pages: objectPages,
    accepted_objects: accepted.length,
    historical_objects: historical.length,
    rejected_sample_size: (state.rejected || []).length,
    pending_objects: (state.pending || []).length,
    warnings
  };
  writeText(join(DIST, 'build-summary.json'), JSON.stringify(summary, null, 2) + '\n');

  console.log(JSON.stringify(summary, null, 2));
}

main().catch(err => {
  console.error(`BUILD FAILED: ${err.message}`);
  process.exit(1);
});
