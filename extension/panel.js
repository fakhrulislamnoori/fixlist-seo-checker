const $ = (id) => document.getElementById(id);
const C = FixListChecks;
const ICON = { pass: '✓', warn: '!', fail: '✕', info: 'i' };
const WORD = { pass: 'Passed', warn: 'Warning', fail: 'Problem', info: 'Note' };
const POPUP = new URLSearchParams(location.search).get('view') === 'popup';
let windowId, tabId, data, result, scanNo = 0, mobile = false, brand = {}, bannerFor = '', reloading = 0;

function h(tag, props, ...kids) {
  const e = document.createElement(tag);
  Object.entries(props || {}).forEach(([k, v]) => { if (k === 'class') e.className = v; else if (k in e) e[k] = v; else e.setAttribute(k, v); });
  e.append(...kids.flat().filter((x) => x !== null && x !== undefined && x !== false && x !== ''));
  return e;
}
const icon = (s) => h('span', { class: 'ico ' + s, role: 'img', 'aria-label': WORD[s] }, ICON[s]);
function toast(t) { $('toast').textContent = t; $('toast').classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(() => $('toast').classList.remove('on'), 1800); }
async function copy(text, label) { try { await navigator.clipboard.writeText(text); toast(label + ' copied'); } catch { toast('Copy did not work. Please try again.'); } }

// ---------- Scan ----------
function showEmpty(title, text) { $('app').hidden = true; $('empty').hidden = false; $('empty-title').textContent = title; $('empty-text').textContent = text; }
function notice(text, button, run) {
  $('notice').hidden = !text;
  $('notice').replaceChildren(text || '', ...(button ? [h('button', { type: 'button', onclick: run }, button)] : []));
}
async function scan(id) {
  const mine = ++scanNo;
  notice('');
  if (!data) showEmpty('Checking the page…', 'This takes a few seconds.');
  $('rescan').disabled = true; $('rescan').textContent = 'Scanning…';
  let got = null, error = '';
  try {
    const [r] = await chrome.scripting.executeScript({ target: { tabId: id }, files: ['collect.js'] });
    got = r && r.result;
  } catch (e) { error = e.message || ''; }
  if (mine !== scanNo) return;
  $('rescan').disabled = false; $('rescan').textContent = 'Scan again';
  if (!got || !got.html) {
    if (/must request permission|Cannot access contents of (the )?(page|url)/i.test(error) && !/chrome:|chrome-extension:|gallery/i.test(error)) {
      if (data) notice('Click the FixList icon in the Chrome toolbar to check this page.');
      else showEmpty('Click the FixList icon', 'Chrome gives FixList access to a page only when you click its icon in the toolbar.');
    } else { data = null; $('rescan').hidden = true; $('url').textContent = ''; showEmpty('This page cannot be checked', 'Chrome does not let extensions read some pages, such as Chrome settings, the Chrome Web Store, new tabs and PDF files. Open a normal web page and click the FixList icon.'); }
    return;
  }
  const same = data && data.url === got.url;
  const untouched = same && $('new-title').value === data.title && $('new-desc').value === data.description;
  tabId = id; data = got; bannerFor = '';
  data.titleWidth = width(data.title, TITLE_FONT);
  if (untouched) { $('new-title').value = data.title; $('new-desc').value = data.description; }
  if (!same) {
    const d = (await getDrafts())[data.url];
    if (mine !== scanNo) return;
    $('new-title').value = d ? d.title : data.title; $('new-desc').value = d ? d.desc : data.description;
  }
  $('url').textContent = data.url.replace(/^https?:\/\//, ''); $('url').title = data.url;
  $('empty').hidden = true; $('app').hidden = false; $('rescan').hidden = false;
  render();
  if (data.moved) notice('This site changed pages without reloading, so some tags may belong to the previous page.', 'Reload and check', () => { reloading = tabId; notice('Reloading the page…'); chrome.tabs.reload(tabId); });
}

// ---------- Render ----------
function render() {
  result = C.runChecks(data, $('keyword').value);
  renderSummary(); renderSnippet(); renderContent(); renderImages(); renderLinks();
}
function item(c) {
  return h('div', { class: 'item' }, icon(c.status), h('div', {}, h('b', {}, c.name), h('p', { class: 'found' }, c.found), ['warn', 'fail'].includes(c.status) && h('p', {}, c.fix)));
}
function fold(title, open, ...kids) { return h('details', { open }, h('summary', {}, title), h('div', {}, ...kids)); }

function renderSummary() {
  const s = result.score;
  $('score').textContent = s; $('score').className = s >= 80 ? 'pass' : s >= 50 ? 'warn' : 'fail';
  const ok = result.index.ok, other = ok && result.index.other;
  $('index-answer').replaceChildren(h('strong', { class: !ok ? 'fail' : other ? 'warn' : 'pass' }, !ok ? 'Google cannot index this page' : other ? 'Google may index another page instead' : 'Nothing blocks Google from indexing this page'), h('p', {}, other ? 'The canonical tag points to a different address.' : result.index.reason));
  renderDetails();
  const kw = result.checks.filter((c) => c.id.startsWith('kw-'));
  $('kw-places').replaceChildren(...kw.map((c) => h('li', { title: c.found }, icon(c.status), ' ', c.id === 'kw-count' ? c.found.replace(/ in the main content.*/, '') : c.name.replace(/^Keyword in (an )?/, '').replace(/^./, (x) => x.toUpperCase()))));
  $('fix-title').textContent = result.topTitle;
  $('fixes').replaceChildren(...(result.top.length ? result.top.map((c) => h('li', {}, h('div', {}, h('b', {}, c.name), h('p', { class: 'found' }, c.found), h('p', {}, c.fix)))) : [h('li', {}, h('p', {}, 'This page passed all FixList checks. Content quality, backlinks and rankings are not checked.'))]));
  const by = (st) => result.checks.filter((c) => c.status === st);
  const groups = [['fail', 'Problems'], ['warn', 'Warnings'], ['pass', 'Passed'], ['info', 'Notes']];
  $('all').replaceChildren(h('h2', {}, 'All checks'), ...groups.filter(([st]) => by(st).length).map(([st, t]) => fold(t + ' (' + by(st).length + ')', false, by(st).map(item))));
}

// The facts SEO people look for first, always visible at the top of Summary.
function renderDetails() {
  const st = (id) => result.checks.find((c) => c.id === id).status;
  const chars = (t) => { const n = [...t].length; return n + (n === 1 ? ' character' : ' characters'); };
  const row = (name, status, small, ...value) => h('div', {}, h('dt', {}, name, small && h('small', { class: status }, small)), h('dd', {}, ...value));
  const mark = (s, text) => [icon(s), ' ' + text];
  const edit = () => h('button', { type: 'button', class: 'plain', onclick: () => openTab($('t-snippet')) }, 'Edit');
  const canon = st('canonical'), own = canon === 'pass';
  const robots = [...data.robots, data.xRobots && 'header: ' + data.xRobots].filter(Boolean).join(', ');
  const count = (n, label, cls) => h('div', {}, h('span', {}, label), h('b', { class: cls || '' }, String(n)));
  const level = (n) => data.headings.filter((x) => x.level === n).length;
  const origin = new URL(data.url).origin;
  $('details').replaceChildren(
    h('dl', { class: 'facts' },
      row('Title', st('title'), chars(data.title), data.title || 'Missing', ' ', edit()),
      row('Description', st('desc'), chars(data.description), data.description || 'Missing', ' ', edit()),
      row('URL', data.status < 400 ? 'pass' : 'fail', data.status && !data.moved ? 'Status ' + data.status : '', data.url),
      row('Indexed?', '', '', h('a', { class: 'btn', href: C.googleCheckUrl(data.url), target: '_blank', rel: 'noopener noreferrer', title: 'Opens a Google search for this page. For a sure answer, use URL Inspection in Search Console.' }, 'Check in Google'), h('p', { class: 'hint' }, 'Look for this exact address in the results.')),
      row('Canonical', '', '', ...mark(canon, own ? 'Points to this page' : data.canonicals.join(', ') || 'Not set')),
      row('Robots tag', '', '', ...mark(result.index.ok ? 'pass' : 'fail', robots || 'Not set, so indexing is allowed')),
      row('Language', '', '', ...mark(st('lang'), data.lang || 'Not set'))),
    h('div', { class: 'counts' }, [1, 2, 3, 4, 5, 6].map((n) => count(level(n), 'H' + n, n === 1 ? st('h1') : '')),
      count(data.images.length, 'Images'), count(data.links.filter((l) => ['internal', 'external'].includes(l.kind)).length, 'Links'), count(data.wordCount, 'Main words', st('words'))),
    h('div', { class: 'quick' }, link(origin + '/robots.txt', 'Robots.txt'), data.sitemaps.length ? link(data.sitemaps[0], 'Sitemap') : h('span', { class: 'warn' }, 'No sitemap found')));
}

const ctx = document.createElement('canvas').getContext('2d');
function width(text, font) { ctx.font = font; return ctx.measureText(text).width; }
function cut(text, font, max) {
  if (width(text, font) <= max) return text;
  let t = text;
  while (t && width(t + ' ...', font) > max) t = t.includes(' ') ? t.replace(/\s*\S+\s*$/, '') : t.slice(0, -1);
  return (t || text.slice(0, 40)) + ' ...';
}
const TITLE_FONT = '20px Arial, sans-serif', DESC_FONT = '14px Arial, sans-serif';
// Width decides for titles: a title over the guide is fine when it still fits.
function meter(el, text, [min, max], tooWide, byWidth) {
  const len = [...text].length;
  const st = !len ? 'fail' : len < min || (len > max && !byWidth) || tooWide ? 'warn' : 'pass';
  const say = !len ? 'Empty' : len < min ? (min - len) + ' more to reach ' + min : len > max ? byWidth && !tooWide ? 'A little long, but it should fit in Google' : (len - max) + ' over the limit' : tooWide ? 'Good count, but wide letters may get cut off' : 'Good length';
  const kw = $('keyword').value.trim(), m = kw && C.norm(kw) ? C.matchKeyword(text, kw) : '';
  const bar = h('i'); bar.style.width = Math.min(100, len / max * 100) + '%';
  el.replaceChildren(h('div', { class: 'bar ' + st }, bar), h('span', { class: st }, len + ' / ' + min + '–' + max + ' characters. ' + say + '.'), ...(m ? [h('span', { class: 'sub' }, icon(m === 'exact' ? 'pass' : m === 'partial' ? 'warn' : 'fail'), m === 'exact' ? ' Keyword is in the text' : m === 'partial' ? ' Keyword words are there, but not as a phrase' : ' Keyword is missing')] : []));
}
function renderSnippet() {
  const t = $('new-title').value.replace(/\s+/g, ' ').trim(), d = $('new-desc').value.replace(/\s+/g, ' ').trim();
  const u = new URL(data.url);
  let path = u.pathname; try { path = decodeURIComponent(path); } catch { /* keep encoded */ }
  $('pv-url').textContent = [u.host, ...path.split('/').filter(Boolean)].join(' › ');
  $('pv-title').textContent = t ? cut(t, TITLE_FONT, mobile ? 520 : 600) : 'No title';
  $('pv-desc').textContent = d ? cut(d, DESC_FONT, mobile ? 800 : 960) : 'No description. Google will choose text from the page.';
  $('preview').style.maxWidth = mobile ? '300px' : '';
  $('pv-desktop').setAttribute('aria-pressed', !mobile); $('pv-mobile').setAttribute('aria-pressed', mobile);
  meter($('title-meter'), t, C.LIMITS.title, width(t, TITLE_FONT) > C.LIMITS.titleWidth, true);
  meter($('desc-meter'), d, C.LIMITS.description, width(d, DESC_FONT) > 960);
}

function stats(list) { return h('div', { class: 'stats' }, list.map(([v, t, st]) => h('div', {}, h('b', { class: st || '' }, String(v)), h('span', {}, t)))); }
function long(list, make, max = 100) {
  const ul = h('ul', { class: 'list' }, list.slice(0, max).map(make));
  return list.length <= max ? [ul] : [ul, h('p', { class: 'fine' }, 'Showing the first ' + max + ' of ' + list.length + '.')];
}
const isWeb = (u) => /^https?:/i.test(u);
const link = (u, text) => isWeb(u) ? h('a', { href: u, target: '_blank', rel: 'noopener noreferrer' }, text || u) : h('span', {}, text || u);
const imageIssue = (i) => [i.alt === null && !i.decorative && 'No alt text', i.broken && 'Broken', i.big && 'Oversized', i.waiting && 'Not loaded'].filter(Boolean).join(', ');
function imageRow(i) {
  const name = i.src.startsWith('data:') ? 'Embedded image' : decodeURIComponentSafe(i.src.split(/[?#]/)[0].split('/').pop()) || i.src;
  const noAlt = i.alt === null && !i.decorative, bad = [i.broken && 'Broken', i.big && 'Oversized', i.waiting && 'Not loaded'].filter(Boolean).join(', ');
  return h('li', {}, link(i.src, name),
    h('span', { class: noAlt ? 'alt warn' : 'alt' }, i.alt ? 'Alt: ' + i.alt : i.alt === null ? noAlt ? 'No alt text' : 'No alt text, marked as decoration' : 'Alt is empty'),
    h('span', { class: 'sub' }, (i.w ? i.w + ' × ' + i.h + ' px' : 'Size unknown') + (i.shown ? ', shown ' + i.shown + ' px wide' : '')),
    bad && h('span', { class: 'sub warn' }, bad));
}
function download(name, rows) {
  const a = h('a', { href: URL.createObjectURL(new Blob([C.toCsv(rows)], { type: 'text/csv' })), download: name + '-' + new URL(data.url).hostname.replace(/^www\./, '') + '.csv' });
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  toast('CSV downloaded');
}
const csvButton = (text, run) => h('button', { type: 'button', class: 'csv', onclick: run }, text);
function linksCsv() {
  download('links', [['Text', 'Address', 'Type', 'Nofollow', 'In main content', 'Problem'],
    ...data.links.map((l) => [l.text, l.href, l.kind === 'other' ? 'phone, email or other' : l.kind, l.nofollow ? 'yes' : 'no', l.content ? 'yes' : 'no', C.linkIssue(l)])]);
}
function imagesCsv() {
  download('images', [['Image', 'Alt text', 'Width', 'Height', 'Shown width', 'Problem'],
    ...data.images.map((i) => [i.src.startsWith('data:') ? 'Embedded image' : i.src, i.alt || '', i.w || '', i.h || '', i.shown || '', imageIssue(i)])]);
}
function phrases() {
  const table = (size, name) => {
    const list = C.topPhrases(data.text, size);
    return h('div', {}, h('h3', {}, name), list.length ? h('ul', { class: 'phrases' }, list.map((p) => h('li', {}, h('span', {}, p.phrase), h('b', {}, String(p.count))))) : h('p', { class: 'fine' }, 'No phrase was found more than once.'));
  };
  return h('div', { class: 'two' }, table(2, 'Two words'), table(3, 'Three words'));
}
function renderContent() {
  let prev = 0;
  const heads = data.headings.map((x, n) => {
    const bad = !x.text ? 'Empty heading' : prev && x.level > prev + 1 ? 'Skips from H' + prev + ' to H' + x.level : x.level === 1 && data.headings.slice(0, n).some((y) => y.level === 1) ? 'More than one H1' : '';
    prev = x.level;
    const li = h('li', {}, h('span', { class: 'tag' }, 'H' + x.level), x.text || '(empty)', bad && h('span', { class: 'sub warn' }, bad), x.added && h('span', { class: 'sub warn' }, 'Not in the original HTML. JavaScript or another extension may have added it.'), x.hidden && h('span', { class: 'sub' }, 'Hidden on this screen'));
    li.style.paddingLeft = (x.level - 1) * 12 + 'px';
    return li;
  });
  $('p-content').replaceChildren(
    stats([[data.wordCount, 'main words'], [data.pageWords, 'whole page'], [data.headings.length, 'headings']]),
    h('p', { class: 'fine' }, 'The whole page includes the menu, footer and widgets, and many tools show that number. FixList uses the main words.'),
    fold('Headings (' + data.headings.length + ')', true, heads.length ? h('ul', { class: 'list' }, heads) : h('p', {}, 'No headings were found.')),
    fold('Most used phrases', true, phrases()));
}
function renderImages() {
  const I = data.images, noAlt = I.filter((i) => i.alt === null && !i.decorative), empty = I.filter((i) => i.alt !== null && !i.alt.trim()), broken = I.filter((i) => i.broken), big = I.filter((i) => i.big), waiting = I.filter((i) => i.waiting).length;
  if (!I.length) return $('p-images').replaceChildren(h('p', {}, 'No images were found on this page.'));
  const list = (name, items, none, open) => fold(name + ' (' + items.length + ')', open && items.length > 0 && items.length < 15, items.length ? long(items, imageRow, 200) : h('p', {}, none));
  $('p-images').replaceChildren(
    stats([[I.length, 'images'], [noAlt.length, 'missing alt', noAlt.length ? 'warn' : 'pass'], [empty.length, 'empty alt'], [broken.length, 'broken', broken.length ? 'fail' : 'pass'], [big.length, 'oversized', big.length ? 'warn' : 'pass']]),
    waiting ? h('p', { class: 'fine' }, icon('warn'), ' ' + (waiting === 1 ? '1 image has' : waiting + ' images have') + ' not loaded yet. Scroll down the page to the end, then click Scan again.') : '',
    list('Missing alt text', noAlt, 'None. Every image has an alt attribute.', true),
    fold('Empty alt text (' + empty.length + ')', false, h('p', { class: 'fine' }, 'Empty alt text is correct for decoration. Images that show something useful need a description.'), empty.length ? long(empty, imageRow, 200) : h('p', {}, 'None found.')),
    list('Broken images', broken, 'None found.', true),
    list('Oversized images', big, 'None found.', true),
    list('All images', I, '', false),
    csvButton('Download images (CSV)', imagesCsv));
}
function renderLinks() {
  const L = data.links, kind = (k) => L.filter((l) => l.kind === k);
  const web = L.filter((l) => ['internal', 'external'].includes(l.kind));
  const row = (l) => h('li', {}, l.text ? h('span', {}, l.text) : h('span', { class: 'warn' }, '(no text)'), l.nofollow && h('span', { class: 'sub' }, 'nofollow'), h('span', { class: 'sub' }, link(l.href)));
  const issues = L.filter(C.linkIssue), unique = new Set(web.map((l) => l.href.split('#')[0])).size;
  const nofollow = web.filter((l) => l.nofollow);
  const tech = ['index', 'canonical', 'https', 'viewport', 'js', 'schema', 'social', 'sitemap', 'lang', 'hreflang'].map((id) => result.checks.find((c) => c.id === id)).filter(Boolean);
  const pair = (k, v) => h('li', {}, h('b', {}, k), h('span', { class: 'sub' }, v || 'Not set'));
  const rt = data.robotsTxt;
  const tests = [['PageSpeed Insights', 'https://pagespeed.web.dev/analysis?url='], ['Rich Results Test', 'https://search.google.com/test/rich-results?url=']];
  $('p-links').replaceChildren(
    stats([[web.length, 'total'], [unique, 'unique'], [kind('internal').length, 'internal'], [kind('external').length, 'external'], [nofollow.length, 'nofollow'], [issues.length, 'to check', issues.length ? 'warn' : 'pass']]),
    h('h2', {}, 'Links'),
    fold('Needs attention (' + issues.length + ')', issues.length > 0 && issues.length < 15, issues.length ? long(issues, row) : h('p', {}, 'No empty or weak links were found.')),
    fold('Internal links (' + kind('internal').length + ')', false, long(kind('internal'), row)),
    fold('External links (' + kind('external').length + ')', false, long(kind('external'), row)),
    L.length ? csvButton('Download links (CSV)', linksCsv) : '',
    h('h2', {}, 'Technical'), h('div', {}, tech.map(item)),
    fold('Tag details', false, h('ul', { class: 'list' },
      pair('Canonical', data.canonicals.join(', ')), pair('Robots tag', data.robots.join(', ') || 'Not set, so indexing is allowed'), pair('X-Robots-Tag header', data.xRobots),
      pair('robots.txt', !rt ? 'Could not be read' : rt.body ? 'Found' : rt.status >= 500 ? 'Server error ' + rt.status : 'Not found, so nothing is blocked'), pair('Sitemap', data.sitemaps.join(', ') || 'Not found'),
      pair('Schema types', data.schema.types.join(', ') || 'None'), ...data.schema.errors.map((e) => pair('Schema error', e)),
      ...Object.entries(data.social).map(([k, v]) => pair(k, v)), ...data.hreflang.map((x) => pair('hreflang ' + x.lang, x.href)))),
    h('h2', {}, 'Test with Google'), h('p', { class: 'fine' }, 'These open Google\'s own tools and send them this page\'s address.'),
    h('div', { class: 'buttons' }, tests.map(([t, u]) => h('button', { type: 'button', onclick: () => chrome.tabs.create({ url: u + encodeURIComponent(data.url) }) }, t))));
}

// ---------- Report ----------
function readBrand() { return { name: $('r-name').value.trim(), site: $('r-site').value.trim(), credit: $('r-credit').checked, logo: brand.logo || '' }; }
async function saveBrand() { brand = readBrand(); try { await chrome.storage.local.set({ brand }); } catch { toast('Your details could not be saved.'); } }
function showLogo() { $('logo-now').hidden = !brand.logo; if (brand.logo) $('logo-img').src = brand.logo; }
// Save on every key press, because a pop-up can close before a field loses focus.
['r-name', 'r-site', 'r-credit'].forEach((id) => $(id).addEventListener('input', saveBrand));
$('r-logo').addEventListener('change', () => {
  const f = $('r-logo').files[0];
  if (!f) return;
  if (!/^image\/(png|jpeg|webp)$/.test(f.type) || f.size > 500 * 1024) { toast('Choose a PNG or JPG up to 500 KB.'); $('r-logo').value = ''; return; }
  const r = new FileReader();
  r.onload = () => { brand.logo = r.result; showLogo(); saveBrand(); };
  r.readAsDataURL(f);
});
$('logo-remove').addEventListener('click', () => { brand.logo = ''; $('r-logo').value = ''; showLogo(); saveBrand(); });
// The exact images and links behind each problem, so a developer can find them.
const { shortUrl } = C;
function evidence() {
  const name = (i) => i.src.startsWith('data:') ? 'Embedded image' : decodeURIComponentSafe(i.src.split(/[?#]/)[0].split('/').pop()) || i.src;
  const url = (u) => isWeb(u) ? u : '';
  const group = (title, list) => {
    const map = new Map();
    list.forEach((x) => { const k = x.text + '|' + x.note + '|' + (x.url || ''); if (map.has(k)) map.get(k).times++; else map.set(k, { ...x, times: 1 }); });
    const all = [...map.values()];
    return { title: title + ' (' + list.length + ')', items: all.slice(0, 300), more: Math.max(0, all.length - 300) };
  };
  const img = data.images, L = data.links;
  const issue = (...names) => L.filter((l) => names.includes(C.linkIssue(l)));
  let prev = 0;
  const skips = [];
  data.headings.forEach((x) => { if (prev && x.level > prev + 1) skips.push({ text: x.text || '(empty heading)', note: 'H' + prev + ' to H' + x.level }); prev = x.level; });
  const h1 = data.headings.filter((x) => x.level === 1);
  return [
    group('H1 headings', h1.length > 1 ? h1.map((x) => ({ text: x.text || '(empty)', note: x.added ? 'Not in the original HTML' : '' })) : []),
    group('Skipped heading levels', skips),
    group('Images without alt text', img.filter((i) => i.alt === null && !i.decorative).map((i) => ({ text: name(i), note: '', url: url(i.src) }))),
    group('Broken images', img.filter((i) => i.broken).map((i) => ({ text: name(i), note: '', url: url(i.src) }))),
    group('Oversized images', img.filter((i) => i.big).map((i) => ({ text: name(i), note: i.w + ' px wide, shown at ' + i.shown + ' px', url: url(i.src) }))),
    group('Links without text or address', issue('No address', 'No text').map((l) => ({ text: l.text || '(no text)', note: [l.kind === 'empty' ? 'Address: ' + shortUrl(l.href) : shortUrl(l.href), l.hint && 'Find it: ' + l.hint].filter(Boolean).join(', ') }))),
    group('Links with weak text', issue('Weak text').map((l) => ({ text: l.text, note: shortUrl(l.href), url: url(l.href) }))),
    group('Schema errors', data.schema.errors.map((e) => ({ text: e, note: '' })))
  ].filter((g) => g.items.length);
}
function decodeURIComponentSafe(s) { try { return decodeURIComponent(s); } catch { return s; } }
$('open-report').addEventListener('click', async () => {
  await saveBrand();
  const id = 'report_' + Date.now();
  const old = Object.keys(await chrome.storage.session.get(null)).filter((k) => k.startsWith('report_')).sort().slice(0, -4);
  await chrome.storage.session.remove(old);
  await chrome.storage.session.set({ [id]: { brand, client: $('r-client').value.trim(), note: $('r-note').value.trim(), keyword: $('keyword').value.trim(), date: Date.now(),
    url: data.url, moved: data.moved, title: data.title, description: data.description, newTitle: $('new-title').value.trim(), newDescription: $('new-desc').value.trim(),
    facts: { levels: [1, 2, 3, 4, 5, 6].map((n) => data.headings.filter((x) => x.level === n).length), words: data.wordCount, images: data.images.length, internal: data.links.filter((l) => l.kind === 'internal').length, external: data.links.filter((l) => l.kind === 'external').length },
    evidence: evidence(), score: result.score, checks: result.checks, top: result.top, topTitle: result.topTitle, index: result.index } });
  chrome.tabs.create({ url: chrome.runtime.getURL('report.html') + '?id=' + id });
});

// ---------- Remember what was typed (until Chrome closes) ----------
async function getDrafts() { return (await chrome.storage.session.get('drafts')).drafts || {}; }
async function saveDraft() {
  const url = data.url, title = $('new-title').value, desc = $('new-desc').value;
  const drafts = await getDrafts();
  delete drafts[url];
  if (title !== data.title || desc !== data.description) drafts[url] = { title, desc };
  await chrome.storage.session.set({ drafts: Object.fromEntries(Object.entries(drafts).slice(-20)) });
}
const saveForm = () => chrome.storage.session.set({ form: { keyword: $('keyword').value, client: $('r-client').value, note: $('r-note').value } });
['keyword', 'r-client', 'r-note'].forEach((id) => $(id).addEventListener('input', saveForm));

// "Keep open" moves FixList from the pop-up to Chrome's side panel.
async function keepOpen() {
  const opening = chrome.sidePanel.open({ windowId });
  await Promise.all([opening, chrome.storage.session.set({ ['scan_' + windowId]: { tabId, at: Date.now() } })]);
  window.close();
}
$('keep').onclick = keepOpen; $('logo-keep').onclick = keepOpen;

// ---------- Events ----------
$('kw-form').addEventListener('submit', (e) => { e.preventDefault(); render(); });
$('keyword').addEventListener('change', () => { if (data) render(); });
['new-title', 'new-desc'].forEach((id) => $(id).addEventListener('input', () => { renderSnippet(); saveDraft(); }));
$('pv-desktop').onclick = () => { mobile = false; renderSnippet(); };
$('pv-mobile').onclick = () => { mobile = true; renderSnippet(); };
$('copy-title').onclick = () => copy($('new-title').value.trim(), 'Title');
$('copy-desc').onclick = () => copy($('new-desc').value.trim(), 'Description');
$('copy-html').onclick = () => {
  const esc = (s) => s.trim().replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  copy('<title>' + esc($('new-title').value) + '</title>\n<meta name="description" content="' + esc($('new-desc').value) + '">', 'HTML');
};
$('reset').onclick = () => { $('new-title').value = data.title; $('new-desc').value = data.description; renderSnippet(); saveDraft(); };
$('copy-results').onclick = () => {
  const lines = ['FixList: ' + data.url, 'Score: ' + result.score + '/100', $('index-answer').querySelector('strong').textContent + '. ' + $('index-answer').querySelector('p').textContent];
  if ($('keyword').value.trim()) lines.push('Keyword: ' + $('keyword').value.trim());
  if (result.top.length) lines.push('', result.topTitle, ...result.top.map((c, i) => (i + 1) + '. ' + c.name + ': ' + c.found + ' ' + c.fix));
  lines.push('', 'All checks', ...result.checks.map((c) => '[' + WORD[c.status] + '] ' + c.name + ': ' + c.found));
  copy(lines.join('\n'), 'Results');
};
$('rescan').onclick = () => scan(tabId);
const tabs = [...document.querySelectorAll('[role=tab]')];
function openTab(t) {
  tabs.forEach((x) => { const on = x === t; x.setAttribute('aria-selected', on); x.tabIndex = on ? 0 : -1; $(x.getAttribute('aria-controls')).hidden = !on; });
  scrollTo(0, 0);
}
tabs.forEach((t, i) => {
  t.onclick = () => openTab(t);
  t.onkeydown = (e) => { const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (d) { const x = tabs[(i + d + tabs.length) % tabs.length]; openTab(x); x.focus(); } };
});

function offer(id, text) { if (bannerFor !== text + id) { bannerFor = text + id; notice(text, 'Check this page', () => scan(id)); } }
chrome.tabs.onActivated.addListener((i) => {
  if (!data || i.windowId !== windowId) return;
  if (i.tabId === tabId) { bannerFor = ''; notice(''); } else offer(i.tabId, 'You switched tabs. These results are for the previous page.');
});
chrome.tabs.onUpdated.addListener((id, info) => {
  if (id === reloading && info.status === 'complete') { reloading = 0; scan(id); return; }
  if (data && id === tabId && info.status === 'complete') offer(id, 'The page was reloaded or changed. These results may be old.');
});
if (!POPUP) chrome.runtime.onMessage.addListener((m, from, reply) => { if (m.scanTab && m.inWindow === windowId) { reply(true); scan(m.scanTab); } });
if (!POPUP) chrome.storage.onChanged.addListener((ch, area) => { const s = ch['scan_' + windowId]; if (area === 'session' && s && s.newValue) scan(s.newValue.tabId); });

if (POPUP) { document.body.classList.add('popup'); $('keep').hidden = false; $('r-logo').hidden = true; $('logo-keep').hidden = false; }
(async () => {
  windowId = (await chrome.windows.getCurrent()).id;
  brand = (await chrome.storage.local.get('brand')).brand || {};
  $('r-name').value = brand.name || ''; $('r-site').value = brand.site || ''; $('r-credit').checked = brand.credit !== false; showLogo();
  const form = (await chrome.storage.session.get('form')).form || {};
  $('keyword').value = form.keyword || ''; $('r-client').value = form.client || ''; $('r-note').value = form.note || '';
  if (POPUP) {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    tabId = tab.id;
    // If the side panel is already open, update it instead of showing a second FixList.
    const taken = await chrome.runtime.sendMessage({ scanTab: tabId, inWindow: windowId }).catch(() => null);
    if (taken) { window.close(); return; }
    scan(tabId);
    return;
  }
  const s = (await chrome.storage.session.get('scan_' + windowId))['scan_' + windowId];
  if (s && !scanNo && Date.now() - s.at < 15000) scan(s.tabId);
})();
