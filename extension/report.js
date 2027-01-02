const WORD = { pass: 'Passed', warn: 'Warning', fail: 'Problem', info: 'Note' };
function h(tag, cls, ...kids) { const e = document.createElement(tag); if (cls) e.className = cls; e.append(...kids.flat().filter(Boolean)); return e; }
const table = (cls, head, rows) => { const t = h('table', cls, h('thead', '', h('tr', '', head.map((x) => h('th', '', x)))), h('tbody', '', rows)); return t; };

// The client does not have Rankuva, so leave out hints about its tabs.
const forClient = (t) => t.replace(/ The \w+ tab lists them\./, '').replace(' ' + RankuvaChecks.SCROLL, '').replace(' ' + RankuvaChecks.RELOAD, '');
const anchor = (text, url) => url ? Object.assign(h('a', '', text), { href: url, target: '_blank', rel: 'noopener' }) : text;

// The second half: everything Rankuva found on the page.
function addDetails(page, r, host, fact) {
  const F = r.full, head = (t) => page.append(h('h2', '', t)), sub = (t) => page.append(h('h3', '', t)), say = (t) => page.append(h('p', 'found small', t));
  const facts = (rows, cls = 'facts') => page.append(h('table', cls, h('tbody', '', rows)));
  const rest = (g) => { if (g.more) page.append(h('p', 'found more', 'And ' + g.more + ' more. The CSV file from Rankuva has the full list.')); };
  const times = (x) => x.times > 1 && ' × ' + x.times;
  page.append(h('h1', 'part', 'Full details'), h('p', 'meta', 'Everything Rankuva found on this page.'));

  if (r.stale) {
    head('Social sharing and schema');
    say('Not checked, because the site changed pages without reloading.');
  } else {
    const S = F.social, title = S['og:title'] || r.title, desc = S['og:description'] || r.description, pic = S['og:image'];
    head('Social sharing (Open Graph and X)');
    const note = h('p', 'found small', pic ? 'The sharing image was too slow, so it is not shown here. Open the report again to see it.' : 'No sharing image is set (og:image). Add one of 1200 × 630 px.'), box = h('div', 'pic', 'No image');
    if (/^https?:/i.test(pic || '')) {
      const img = Object.assign(new Image(), { alt: '', referrerPolicy: 'no-referrer' });
      img.onload = () => { const x = RankuvaChecks.shareImage(img.naturalWidth, img.naturalHeight); note.textContent = x.text; };
      img.onerror = () => { box.replaceChildren('The image did not load'); note.textContent = 'The sharing image did not load.'; };
      img.src = pic;
      box.replaceChildren(img);
    }
    page.append(h('section', 'card', box, h('div', 'in', h('small', '', host), h('strong', '', title || 'No title'), h('p', '', desc))), note);
    facts(['og:title', 'og:description', 'og:image', 'og:type', 'og:url', 'og:site_name', 'twitter:card', 'twitter:title', 'twitter:description', 'twitter:image'].map((k) => fact(k, S[k] || h('span', 'found', 'Not set'))), 'facts wide');

    head('Schema (' + F.schema.length + ')');
    F.schemaErrors.forEach((e) => page.append(h('p', 'fail', 'Code error: ' + e)));
    if (!F.schema.length) say('No schema was found. It is optional, but it can help you get rich results.');
    F.schema.forEach((x) => {
      sub(x.types + (x.name ? ': ' + x.name : ''));
      page.append(h('p', 'small ' + (x.missing.length ? 'fail' : x.rule ? 'pass' : 'info'), x.missing.length ? 'Missing required fields: ' + x.missing.join(', ') : x.rule ? 'No required fields are missing.' : 'Google has no fixed fields for this type.'));
      if (x.optional.length) say('Optional fields you could add: ' + x.optional.join(', '));
      if (x.note) say(x.note);
      facts(x.fields.map(([k, v]) => fact(k, v || 'Empty')), 'facts wide');
    });
  }

  head('Heading outline (' + F.headings.length + ')');
  if (!F.headings.length) say('No headings were found.');
  page.append(h('ul', 'where outline', F.headings.map((x) => { const li = h('li', '', h('b', '', 'H' + x.level), x.text); li.style.paddingLeft = (x.level - 1) * 16 + 'px'; return li; })));

  if (F.phrases.some((l) => l.length)) {
    head('Most used phrases');
    const [a, b] = F.phrases, cell = (p) => p ? [h('td', '', p.phrase), h('td', '', String(p.count))] : [h('td', ''), h('td', '')];
    page.append(table('phrases', ['Two words', 'Times', 'Three words', 'Times'], Array.from({ length: Math.max(a.length, b.length) }, (_, i) => h('tr', '', cell(a[i]), cell(b[i])))));
  }

  if (F.speed) {
    head('Speed details');
    const it = F.speed.item, B = F.speed.blocking;
    facts([it ? fact('Biggest item (LCP)', it.src ? anchor(RankuvaChecks.shortUrl(it.src, 250), it.src) : it.text ? '"' + it.text + '"' : it.tag) : '', fact('Files that hold up the page', B.length ? String(B.length) : 'None')].filter(Boolean), 'facts wide');
    if (B.length) page.append(h('ul', 'where', B.map((x) => h('li', '', h('b', '', x.type === 'CSS' ? 'CSS ' : 'JS '), anchor(x.short, x.url)))));
  }

  const shop = [F.map && fact('Map', F.map), F.review && fact('Google review link', anchor(RankuvaChecks.shortUrl(F.review), F.review)), ...F.profiles.map((x) => fact(x.name, anchor(RankuvaChecks.shortUrl(x.url), x.url))), !r.stale && F.area.length && fact('Area served', F.area.join('; '))].filter(Boolean);
  if (shop.length) { head('Profiles and map'); facts(shop, 'facts wide'); }

  head('Technical tags');
  facts(F.tags.map(([k, v]) => fact(k, r.stale && /^(Canonical|Robots tag)$/.test(k) ? 'Not checked' : v)), 'facts wide');

  const links = (t, g) => {
    if (!g.total) return;
    sub(t + ' (' + g.total + (g.unique < g.total ? ', ' + g.unique + (g.unique === 1 ? ' address' : ' different addresses') : '') + ')');
    page.append(table('links', ['Link text', 'Opens'], g.items.map((x) => h('tr', '', h('td', '', x.text, times(x)), h('td', '', anchor(x.short, x.url), x.nofollow && h('span', 'found', ' nofollow'))))));
    rest(g);
  };
  head('Links');
  say('Nofollow links: ' + F.links.nofollow + '. Internal links outside the main content, such as the menu and footer: ' + F.links.menu + '. They are counted, but not listed here.');
  links('External links', F.links.outside);
  links('Internal links in the main content', F.links.inside);

  if (F.images.total) {
    head('Images (' + F.images.total + ')');
    if (F.widgetImages) say('Images inside review and social widgets: ' + F.widgetImages + '. They are not listed, because you cannot edit them on this page.');
    page.append(table('pics', ['Image', 'Alt text', 'Size in px'], F.images.items.map((x) => h('tr', '', h('td', '', anchor(x.name, x.url), times(x)), h('td', x.noAlt ? 'warn' : '', x.alt), h('td', '', x.size)))));
    rest(F.images);
  }
}
(async () => {
  const id = new URLSearchParams(location.search).get('id');
  const r = id && (await chrome.storage.session.get(id))[id];
  const page = document.getElementById('page');
  if (!r) { page.append(h('h1', '', 'This report has expired'), h('p', 'meta', 'Open Rankuva on the page and create the report again.')); document.querySelector('.bar').remove(); return; }
  const host = new URL(r.url).hostname.replace(/^www\./, '');
  document.title = (r.full ? 'Full SEO report ' : 'SEO report ') + host;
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
  // Shown on the screen only, so it is not in the client's PDF.
  const sizes = r.checks.find((c) => c.id === 'big');
  if (sizes && sizes.found.includes(RankuvaChecks.SCROLL)) page.before(h('p', 'tip', 'Some images had not loaded, so this report is not complete. Go back to the page, scroll to the bottom, click Scan again and make the report again. This message is not in the PDF.'));
  if (r.moved) page.before(h('p', 'tip', 'This site changed pages without reloading, so this report is not complete. Go back to the page, click Reload and check, and make the report again. This message is not in the PDF.'));
  if (r.note) page.append(h('p', 'note', r.note));
  const n = h('b', r.score >= 80 ? 'pass' : r.score >= 50 ? 'warn' : 'fail', String(r.score), h('small', '', 'out of 100'));
  page.append(h('section', 'score', n, h('div', '', h('strong', !r.index.ok ? 'fail' : r.index.other ? 'warn' : 'pass', !r.index.ok ? 'Google cannot index this page' : r.index.other ? 'Google may index another page instead' : 'Nothing blocks Google from indexing this page'), h('p', '', r.index.ok && r.index.other ? 'The canonical tag points to a different address.' : r.index.reason), h('p', 'found', num(count('fail'), 'problem') + ', ' + num(count('warn'), 'warning') + ', ' + count('pass') + ' passed'))));
  if (!r.top.length) page.append(h('p', 'note', forClient(RankuvaChecks.allPassed(r.checks))));
  const chars = (t) => { const k = [...t].length; return ' (' + k + (k === 1 ? ' character)' : ' characters)'); };
  const fact = (k, v) => h('tr', '', h('td', '', k), h('td', '', v));
  page.append(h('h2', '', 'Page details'), h('table', 'facts', h('tbody', '',
    fact('Title', r.title ? h('span', '', r.title, h('span', 'found', chars(r.title))) : 'Missing'),
    fact('Description', r.stale ? 'Not checked' : r.description ? h('span', '', r.description, h('span', 'found', chars(r.description))) : 'Missing'),
    fact('Headings', r.facts.levels.map((x, i) => 'H' + (i + 1) + ': ' + x).join('    ')),
    fact('Content', num(r.facts.words, 'word') + ', ' + num(r.facts.images, 'image') + ', ' + num(r.facts.internal + r.facts.external, 'link') + ' (' + r.facts.internal + ' internal, ' + r.facts.external + ' external)'))));
  if (r.top.length) page.append(h('h2', '', r.topTitle), h('ol', '', r.top.map((c) => h('li', '', h('div', '', h('strong', '', c.name), h('p', 'found', forClient(c.found)), h('p', '', forClient(c.fix)))))));
  if ((r.more || []).length) page.append(h('h2', '', 'Then fix these'), h('ol', 'next', r.more.map((c) => h('li', '', h('div', '', h('strong', '', c.name), h('p', 'found', forClient(c.found)), h('p', '', forClient(c.fix)))))));
  const rows = [['Title', r.title, r.newTitle], ['Description', r.description, r.newDescription]].filter(([, a, z]) => z && a !== z);
  if (rows.length) page.append(h('h2', '', 'Suggested search snippet'), table('snip', ['', 'Current', 'Suggested'], rows.map(([k, a, z]) => h('tr', '', h('td', '', k), h('td', '', a || 'None'), h('td', '', z)))));
  if (r.local) {
    const on = { both: 'on the page and in the schema', page: 'on the page only', schema: 'in the schema only' };
    page.append(h('h2', '', 'Local business details'), h('table', 'facts', h('tbody', '',
      r.local.rows.map((x) => fact(x.label, x.value ? h('span', '', x.value, h('span', 'found', ' (' + (x.as ? 'in the schema, the page says "' + x.as + '"' : on[x.where]) + ')')) : 'Not found')),
      r.local.spots.length ? fact('Location', r.local.spots.map((x) => x.name + ': ' + (x.found || 'missing')).join('    ')) : '')));
  }
  if (r.noSpeed) page.append(h('h2', '', 'Page speed'), h('p', 'found small', forClient(r.noSpeed)));
  else if (r.speed && r.speed.length) page.append(h('h2', '', 'Page speed'), h('table', 'facts speed', h('tbody', '', r.speed.map((x) => h('tr', '', h('td', '', x.name), h('td', x.status, x.value))))), h('p', 'found small', 'Measured on one computer during one visit. Good is up to 2.5 s for LCP, 0.1 for CLS, 1.8 s for FCP and 0.8 s for TTFB.'));
  ['Snippet', 'Content', 'Images', 'Keyword', 'Links', 'Local', 'Technical'].forEach((area) => {
    const list = r.checks.filter((c) => c.area === area);
    if (list.length) page.append(h('h2', '', { Snippet: 'Title and description', Local: 'Local SEO', Technical: 'Technical SEO' }[area] || area), table('', ['Result', 'Check', 'What we found'], list.map((c) => h('tr', '', h('td', c.status, WORD[c.status]), h('td', '', c.name), h('td', '', forClient(c.found))))));
  });
  if (r.evidence.length) {
    page.append(h('h2', '', 'Where to find the problems'));
    r.evidence.forEach((g) => page.append(h('h3', '', g.title), g.head ? table('sizes', g.head, g.items.map((x) => h('tr', '', h('td', '', anchor(x.text, x.url), x.times > 1 && ' × ' + x.times), x.cells.map((c) => h('td', '', c))))) : h('ul', 'where', g.items.map((x) => {
      return h('li', '', anchor(x.text, x.url), x.times > 1 && ' × ' + x.times, x.note && h('span', 'found', x.note));
    })), g.more ? h('p', 'found more', 'And ' + g.more + ' more. Open Rankuva on the page to see them all.') : ''));
  }
  if (r.full) addDetails(page, r, host, fact);
  page.append(h('p', 'fine', 'The score is a guide, not a Google score, and it does not predict rankings.' + (b.credit !== false ? ' Made with Rankuva.' : '')));
  // Do not wait forever for a slow picture.
  const button = document.getElementById('print');
  button.disabled = true;
  button.textContent = 'Preparing…';
  await Promise.race([Promise.all([...page.querySelectorAll('img')].map((i) => i.decode().catch(() => {}))), new Promise((ok) => setTimeout(ok, 15000))]);
  fitPages(page);
  button.disabled = false;
  button.textContent = 'Save as PDF';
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
