const WORD = { pass: 'Passed', warn: 'Warning', fail: 'Problem', info: 'Note' };
function h(tag, cls, ...kids) { const e = document.createElement(tag); if (cls) e.className = cls; e.append(...kids.flat().filter(Boolean)); return e; }
const table = (cls, head, rows) => { const t = h('table', cls, h('thead', '', h('tr', '', head.map((x) => h('th', '', x)))), h('tbody', '', rows)); return t; };

// The client does not have FixList, so leave out hints about its tabs.
const forClient = (t) => t.replace(/ The \w+ tab lists them\./, '');
(async () => {
  const id = new URLSearchParams(location.search).get('id');
  const r = id && (await chrome.storage.session.get(id))[id];
  const page = document.getElementById('page');
  if (!r) { page.append(h('h1', '', 'This report has expired'), h('p', 'meta', 'Open FixList on the page and create the report again.')); document.querySelector('.bar').remove(); return; }
  const host = new URL(r.url).hostname.replace(/^www\./, '');
  document.title = 'SEO report ' + host;
  const b = r.brand;
  if (b.logo || b.name || b.site) {
    const img = b.logo && Object.assign(new Image(), { src: b.logo, alt: b.name || 'Logo' });
    page.append(h('header', 'brand', img || h('span'), h('div', '', b.name && h('strong', '', b.name), b.site)));
  }
  const count = (s) => r.checks.filter((c) => c.status === s).length;
  const num = (n, w) => n + ' ' + w + (n === 1 ? '' : 's');
  page.append(
    h('h1', '', 'On-page SEO report'),
    h('p', 'meta', r.client && h('span', '', 'Prepared for ' + r.client, h('br')), r.url, h('br'), new Date(r.date).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }), r.keyword && h('span', '', h('br'), 'Target keyword: ' + r.keyword)));
  if (r.moved) page.append(h('p', 'note warn', 'This page was checked without a full reload, so some tags may belong to the previous page. Reload the page and create the report again.'));
  if (r.note) page.append(h('p', 'note', r.note));
  const n = h('b', r.score >= 80 ? 'pass' : r.score >= 50 ? 'warn' : 'fail', String(r.score), h('small', '', 'out of 100'));
  page.append(h('section', 'score', n, h('div', '', h('strong', !r.index.ok ? 'fail' : r.index.other ? 'warn' : 'pass', !r.index.ok ? 'Google cannot index this page' : r.index.other ? 'Google may index another page instead' : 'Nothing blocks Google from indexing this page'), h('p', '', r.index.ok && r.index.other ? 'The canonical tag points to a different address.' : r.index.reason), h('p', 'found', num(count('fail'), 'problem') + ', ' + num(count('warn'), 'warning') + ', ' + count('pass') + ' passed'))));
  if (!r.top.length) page.append(h('p', 'note', 'This page passed all FixList checks. Content quality, backlinks and rankings are not checked.'));
  const chars = (t) => { const k = [...t].length; return ' (' + k + (k === 1 ? ' character)' : ' characters)'); };
  const fact = (k, v) => h('tr', '', h('td', '', k), h('td', '', v));
  page.append(h('h2', '', 'Page details'), h('table', 'facts', h('tbody', '',
    fact('Title', r.title ? h('span', '', r.title, h('span', 'found', chars(r.title))) : 'Missing'),
    fact('Description', r.description ? h('span', '', r.description, h('span', 'found', chars(r.description))) : 'Missing'),
    fact('Headings', r.facts.levels.map((x, i) => 'H' + (i + 1) + ': ' + x).join('    ')),
    fact('Content', num(r.facts.words, 'word') + ', ' + num(r.facts.images, 'image') + ', ' + num(r.facts.internal + r.facts.external, 'link') + ' (' + r.facts.internal + ' internal, ' + r.facts.external + ' external)'))));
  if (r.top.length) page.append(h('h2', '', r.topTitle), h('ol', '', r.top.map((c) => h('li', '', h('div', '', h('strong', '', c.name), h('p', 'found', c.found), h('p', '', forClient(c.fix)))))));
  const rows = [['Title', r.title, r.newTitle], ['Description', r.description, r.newDescription]].filter(([, a, z]) => z && a !== z);
  if (rows.length) page.append(h('h2', '', 'Suggested search snippet'), table('snip', ['', 'Current', 'Suggested'], rows.map(([k, a, z]) => h('tr', '', h('td', '', k), h('td', '', a || 'None'), h('td', '', z)))));
  if (r.local) {
    const on = { both: 'on the page and in the schema', page: 'on the page only', schema: 'in the schema only' };
    page.append(h('h2', '', 'Local business details'), h('table', 'facts', h('tbody', '',
      r.local.rows.map((x) => fact(x.label, x.value ? h('span', '', x.value, h('span', 'found', ' (' + on[x.where] + ')')) : 'Not found')),
      r.local.spots.length ? fact('Location', r.local.spots.map((x) => x.name + ': ' + (x.found || 'missing')).join('    ')) : '')));
  }
  if (r.speed && r.speed.length) page.append(h('h2', '', 'Page speed'), h('table', 'facts speed', h('tbody', '', r.speed.map((x) => h('tr', '', h('td', '', x.name), h('td', x.status, x.value))))), h('p', 'found small', 'Measured on one computer during one visit. Good is up to 2.5 s for LCP, 0.1 for CLS, 1.8 s for FCP and 0.8 s for TTFB.'));
  if (r.evidence.length) {
    page.append(h('h2', '', 'Where to find the problems'));
    r.evidence.forEach((g) => page.append(h('h3', '', g.title), h('ul', 'where', g.items.map((x) => {
      const name = x.url ? Object.assign(h('a', '', x.text), { href: x.url, target: '_blank', rel: 'noopener' }) : x.text;
      return h('li', '', name, x.times > 1 && ' × ' + x.times, x.note && h('span', 'found', x.note));
    })), g.more ? h('p', 'found more', 'And ' + g.more + ' more. Open FixList on the page to see them all.') : ''));
  }
  ['Snippet', 'Content', 'Images', 'Keyword', 'Links', 'Local', 'Technical'].forEach((area) => {
    const list = r.checks.filter((c) => c.area === area);
    if (list.length) page.append(h('h2', '', { Snippet: 'Title and description', Local: 'Local SEO', Technical: 'Technical SEO' }[area] || area), table('', ['Result', 'Check', 'What we found'], list.map((c) => h('tr', '', h('td', c.status, WORD[c.status]), h('td', '', c.name), h('td', '', c.found)))));
  });
  page.append(h('p', 'fine', 'The score is a guide, not a Google score, and it does not predict rankings.' + (b.credit !== false ? ' Made with FixList.' : '')));
  await Promise.all([...page.querySelectorAll('img')].map((i) => i.decode().catch(() => {})));
  fitPages(page);
})();
// Counts the A4 pages, and prints a little smaller when only a few lines would be left on the last one.
function fitPages(page) {
  const PAGE = (297 - 28) * 96 / 25.4;
  const measure = (zoom) => {
    page.style.zoom = zoom;
    const groups = [];
    let glue = false;
    page.querySelectorAll('header,h1,h2,h3,section,p,li,tr').forEach((e) => {
      if (e.parentElement.closest('header,section,p,li')) return;
      const r = e.getBoundingClientRect(), head = !!e.closest('thead');
      const near = e.matches('.fine') || (e.localName === 'tr' && !head && e.matches(':nth-child(2),:nth-last-child(-n+2)'));
      const last = groups[groups.length - 1];
      if (last && (glue || near)) last.bottom = r.bottom;
      else groups.push({ top: r.top, bottom: r.bottom, head: e.localName === 'tr' && !head ? e.closest('table').querySelector('thead') : null });
      glue = head || /^h[23]$/.test(e.localName);
    });
    let pages = 1, start = groups[0].top, used = 0;
    groups.forEach((g) => {
      if (g.bottom - start > PAGE) { pages++; start = g.top - (g.head ? g.head.getBoundingClientRect().height : 0); }
      used = (g.bottom - start) / PAGE;
    });
    return { pages, used };
  };
  document.body.classList.add('measure');
  const full = measure(1);
  let fit = 1;
  if (full.pages > 1 && full.used < 0.25) fit = [0.97, 0.94, 0.91, 0.88].find((z) => measure(z).pages < full.pages) || 1;
  page.style.zoom = '';
  document.body.classList.remove('measure');
  page.style.setProperty('--fit', fit);
}
document.getElementById('print').onclick = () => window.print();
