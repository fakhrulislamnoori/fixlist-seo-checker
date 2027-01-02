const $ = (id) => document.getElementById(id);
const C = RankuvaChecks;
// "none" in a robots tag means noindex and nofollow, not "no tag".
const robotsText = (v) => String(v || '').replace(/(preview\s*:\s*)?\bnone\b/gi, (m, preview) => preview ? m : m + ' (means noindex, nofollow)');
const ICON = { pass: '✓', warn: '!', fail: '✕', info: 'i' };
const WORD = { pass: 'Passed', warn: 'Warning', fail: 'Problem', info: 'Note' };
const POPUP = new URLSearchParams(location.search).get('view') === 'popup';
let placeSite = '', keywordPage = '', lastKeyword = '', keywords = {}, windowId, tabId, data, result, scanNo = 0, mobile = false, brand = {}, bannerFor = '', reloading = 0;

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
      if (data) notice('Click the Rankuva icon in the Chrome toolbar to check this page.');
      else showEmpty('Click the Rankuva icon', 'Chrome gives Rankuva access to a page only when you click its icon in the toolbar.');
    } else { data = null; $('rescan').hidden = true; $('url').textContent = ''; showEmpty('This page cannot be checked', 'Chrome does not let extensions read some pages, such as Chrome settings, the Chrome Web Store, new tabs and PDF files. Open a normal web page and click the Rankuva icon.'); }
    return;
  }
  const same = data && data.url === got.url;
  const untouched = same && $('new-title').value === data.title && $('new-desc').value === data.description;
  tabId = id; data = got; bannerFor = '';
  data.titleWidth = width(data.title, TITLE_FONT); data.descriptionWidth = width(data.description, DESC_FONT);
  if (untouched) { $('new-title').value = data.title; $('new-desc').value = data.description; }
  if (!same) {
    const d = (await getDrafts())[data.url];
    if (mine !== scanNo) return;
    $('new-title').value = d ? d.title : data.title; $('new-desc').value = d ? d.desc : data.description;
  }
  // A keyword belongs to one page. It comes back with that page, and another page can take it over with one click.
  const pageKey = data.url.split(/[?#]/)[0];
  if (keywordPage !== pageKey) {
    const old = $('keyword').value.trim();
    if (old) { lastKeyword = old; if (keywordPage) keywords[keywordPage] = old; }
    keywordPage = pageKey; $('keyword').value = keywords[pageKey] || ''; saveForm();
  }
  showKeywordOffer();
  // A typed place belongs to one website.
  const site = new URL(data.url).hostname;
  if (placeSite !== site) { $('place').value = ''; placeSite = site; saveForm(); }
  $('url').textContent = data.url.replace(/^https?:\/\//, ''); $('url').title = data.url;
  $('empty').hidden = true; $('app').hidden = false; $('rescan').hidden = false;
  render();
  if (data.moved) notice('This site changed pages without reloading, so some tags may belong to the previous page.', 'Reload and check', () => { reloading = tabId; notice('Reloading the page…'); chrome.tabs.reload(tabId); });
}

// ---------- Render ----------
function render() {
  result = C.runChecks(data, $('keyword').value, $('place').value);
  renderSummary(); renderSnippet(); renderContent(); renderImages(); renderLinks(); renderTech(); renderSpeed(); renderSchema(); renderLocal(); renderSocial(); renderBadges();
}
// Which tab shows the details of each check.
const TAB = { title: 'snippet', desc: 'snippet', h1: 'content', words: 'content', order: 'content', alt: 'images', broken: 'images', big: 'images', size: 'images', internal: 'links', external: 'links', anchors: 'links',
  index: 'tech', canonical: 'tech', https: 'tech', viewport: 'tech', js: 'tech', sitemap: 'tech', lang: 'tech', hreflang: 'tech', schema: 'schema', social: 'social', 'local-schema': 'local', 'local-phone': 'local', 'local-match': 'local', 'local-place': 'local' };
const NAME = { snippet: 'Snippet', content: 'Content', images: 'Images', links: 'Links', tech: 'Technical', schema: 'Schema', local: 'Local', social: 'Social' };
const LEVEL = { critical: ['High priority', 'fail'], high: ['High priority', 'fail'], medium: ['Medium', 'warn'], low: ['Low', 'info'] };
const level = (text, cls) => h('span', { class: 'level ' + cls }, text);
const plural = (n, one) => n + ' ' + one + (n === 1 ? '' : 's');
function renderBadges() {
  Object.keys(NAME).forEach((tab) => {
    const bad = result.checks.filter((c) => TAB[c.id] === tab && ['warn', 'fail'].includes(c.status)), b = $('t-' + tab);
    b.querySelectorAll('em').forEach((e) => e.remove());
    if (bad.length) b.append(h('em', { class: bad.some((c) => c.status === 'fail') ? 'fail' : '', title: plural(bad.length, 'check') + ' to look at' }, String(bad.length)));
  });
}
function item(c) {
  return h('div', { class: 'item' }, icon(c.status), h('div', {}, h('b', {}, c.name), h('p', { class: 'found' }, c.found), ['warn', 'fail'].includes(c.status) && h('p', {}, c.fix)));
}
function fold(title, open, ...kids) { return h('details', { open }, h('summary', {}, title), h('div', {}, ...kids)); }

function renderSummary() {
  const s = result.score;
  $('score').textContent = s; $('score').parentElement.parentElement.className = 'ring ' + (s >= 80 ? 'pass' : s >= 50 ? 'warn' : 'fail');
  $('ring').setAttribute('stroke-dasharray', s + ' 100');
  const ok = result.index.ok, other = ok && result.index.other;
  $('index-answer').replaceChildren(h('strong', { class: !ok ? 'fail' : other ? 'warn' : 'pass' }, !ok ? 'Google cannot index this page' : other ? 'Google may index another page instead' : 'Nothing blocks Google from indexing this page'), h('p', {}, other ? 'The canonical tag points to a different address.' : result.index.reason));
  renderDetails();
  const kw = result.checks.filter((c) => c.id.startsWith('kw-'));
  $('kw-places').replaceChildren(...kw.map((c) => h('li', { title: c.found }, icon(c.status), ' ', c.id === 'kw-count' ? c.found.replace(/ in the main content.*/, '') : c.name.replace(/^Keyword in (an )?/, '').replace(/^./, (x) => x.toUpperCase()))));
  $('fix-title').textContent = result.topTitle;
  $('fixes').replaceChildren(...(result.top.length ? result.top.map((c) => h('li', {}, h('div', {}, h('b', {}, c.name), level(...LEVEL[c.level]), h('p', { class: 'found' }, c.found), h('p', {}, c.fix), TAB[c.id] && h('button', { type: 'button', class: 'plain', onclick: () => openTab($('t-' + TAB[c.id])) }, 'Open ' + NAME[TAB[c.id]])))) : [h('li', {}, h('p', {}, C.allPassed(result.checks)))]));
  const by = (st) => result.checks.filter((c) => c.status === st);
  const groups = [['fail', 'Problems'], ['warn', 'Warnings'], ['pass', 'Passed'], ['info', 'Notes']];
  const chip = (st, t) => by(st).length ? h('button', { type: 'button', class: st, onclick: () => { const d = $('all').querySelector('[data-group=' + st + ']'); d.open = true; d.scrollIntoView(); } }, t) : '';
  $('chips').replaceChildren(...[result.top.length ? h('button', { type: 'button', class: 'go', onclick: () => $('fix-title').scrollIntoView() }, 'See what to fix first') : '', chip('fail', plural(by('fail').length, 'problem')), chip('warn', plural(by('warn').length, 'warning')), chip('pass', by('pass').length + ' passed')].filter(Boolean));
  $('all').replaceChildren(h('h2', {}, 'All checks'), ...groups.filter(([st]) => by(st).length).map(([st, t]) => { const f = fold(t + ' (' + by(st).length + ')', false, by(st).map(item)); f.dataset.group = st; return f; }));
}

// The facts SEO people look for first, always visible at the top of Summary.
function renderDetails() {
  const st = (id) => result.checks.find((c) => c.id === id).status;
  const chars = (t) => { const n = [...t].length; return n + (n === 1 ? ' character' : ' characters'); };
  const row = (name, status, small, ...value) => h('div', {}, h('dt', {}, name, small && h('small', { class: status }, small)), h('dd', {}, ...value));
  const mark = (s, text) => [icon(s), ' ' + text];
  const edit = () => h('button', { type: 'button', class: 'plain', onclick: () => openTab($('t-snippet')) }, 'Edit');
  const canon = st('canonical'), own = canon === 'pass';
  const robots = robotsText([...data.robots, data.xRobots && 'header: ' + data.xRobots].filter(Boolean).join(', '));
  const count = (n, label, cls) => h('div', {}, h('span', {}, label), h('b', { class: cls || '' }, String(n)));
  const inLevel = (n) => data.headings.filter((x) => x.level === n).length;
  const origin = new URL(data.url).origin;
  $('details').replaceChildren(
    h('dl', { class: 'facts' },
      row('Title', st('title'), chars(data.title), data.title || 'Missing', ' ', edit()),
      row('Description', st('desc'), chars(data.description), data.description || 'Missing', ' ', edit()),
      row('URL', data.status < 400 ? 'pass' : 'fail', data.status && !data.moved ? 'Status ' + data.status : '', data.url),
      row('Indexed?', '', '', h('div', { class: 'split' }, h('div', {}, h('a', { class: 'btn', href: C.googleCheckUrl(data.url), target: '_blank', rel: 'noopener noreferrer', title: 'Opens a Google search for this page. For a sure answer, use URL Inspection in Search Console.' }, 'Check in Google'), h('p', { class: 'hint' }, 'Look for this exact address in the results.')),
        h('div', { class: 'tech', title: data.tech ? 'Found in the code of the page.' : 'The page shows no platform. It can be custom coded, or the website hides it.' }, h('small', {}, 'Built with'), h('b', {}, data.tech || 'Custom or hidden')))),
      row('Canonical', '', '', ...mark(canon, own ? 'Points to this page' : result.stale ? 'Not checked until you reload the page' : data.canonicals.join(', ') || 'Not set')),
      row('Robots tag', '', '', ...mark(result.index.ok ? 'pass' : 'fail', robots || 'Not set, so indexing is allowed')),
      row('Language', '', '', ...mark(st('lang'), data.lang || 'Not set'))),
    h('div', { class: 'counts' }, [1, 2, 3, 4, 5, 6].map((n) => count(inLevel(n), 'H' + n, n === 1 ? st('h1') : '')),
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
  const len = [...text].length, fit = byWidth ? '' : C.descriptionFit(text, width(text, DESC_FONT));
  const st = fit ? fit === 'good' ? 'pass' : 'warn' : !len ? 'fail' : len < min || (len > max && !byWidth) || tooWide ? 'warn' : 'pass';
  const say = fit ? { good: 'It should fit in Google', short: 'A little short', long: 'Too wide for Google' }[fit] : !len ? 'Empty' : len < min ? (min - len) + ' more to reach ' + min : len > max ? byWidth && !tooWide ? 'A little long, but it should fit in Google' : (len - max) + ' over the limit' : tooWide ? 'Good count, but wide letters may get cut off' : 'Good length';
  const kw = $('keyword').value.trim(), m = kw && C.norm(kw) ? C.matchKeyword(text, kw) : '';
  const bar = h('i'); bar.style.width = Math.min(100, len / max * 100) + '%';
  el.replaceChildren(h('div', { class: 'bar ' + st }, bar), h('span', { class: st }, len + (fit ? '' : ' / ' + min + '–' + max) + ' characters. ' + say + '.'), ...(m ? [h('span', { class: 'sub' }, icon(m === 'exact' || m === 'place' ? 'pass' : m === 'partial' || m === 'plural' ? 'warn' : 'fail'), m === 'exact' ? ' Keyword is in the text' : m === 'place' ? ' ' + C.placeText(C.placeForm(text, kw)) : m === 'plural' ? ' ' + C.pluralText(C.pluralForm(text, kw)) : m === 'partial' ? ' Keyword words are there, but not as a phrase' : ' Keyword is missing')] : []));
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
const imageIssue = (i) => [i.alt === null && !i.decorative && 'No alt text', i.broken && 'Broken', i.big && 'Oversized', i.noSize && 'No width and height', i.waiting && 'Not loaded'].filter(Boolean).join(', ');
// The file name, or the end of the address when the file has no real name.
function imageName(src) {
  if (src.startsWith('data:')) return 'Embedded image';
  const file = decodeURIComponentSafe(src.split(/[?#]/)[0].split('/').pop());
  return file.length > 3 ? file : C.shortUrl(src);
}
function imageRow(i, big) {
  const name = imageName(i.src);
  const noAlt = i.alt === null && !i.decorative, bad = [i.broken && 'Broken', i.big && big !== true && 'Oversized', i.noSize && 'No width and height', i.waiting && 'Not loaded'].filter(Boolean).join(', ');
  return h('li', {}, link(i.src, name),
    h('span', { class: noAlt ? 'alt warn' : 'alt' }, i.alt ? 'Alt: ' + i.alt : i.alt === null ? noAlt ? 'No alt text' : 'No alt text, marked as decoration' : 'Alt is empty'),
    h('span', { class: 'sub' }, (i.w ? i.w + ' × ' + i.h + ' px' : i.shown || i.waiting ? 'Size unknown' : 'Hidden, not loaded') + (i.shown ? ', shown ' + i.shown + ' px wide' : '')),
    i.big && h('span', { class: 'sub good' }, 'Better size: about ' + C.goodWidth(i) + ' px wide'),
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
    const list = C.topPhrases(data.ownText || data.text, size);
    return h('div', {}, h('h3', {}, name), list.length ? h('ul', { class: 'phrases' }, list.map((p) => h('li', {}, h('span', {}, p.phrase), h('b', {}, String(p.count))))) : h('p', { class: 'fine' }, 'No phrase was found more than once.'));
  };
  return h('div', { class: 'two' }, table(2, 'Two words'), table(3, 'Three words'));
}
function renderContent() {
  let prev = 0;
  const heads = data.headings.map((x, n) => {
    const bad = !x.text ? 'Empty heading. Add text or remove it.' : prev && x.level > prev + 1 ? 'Skips from H' + prev + ' to H' + x.level + '. Use H' + (prev + 1) + ' here.' : x.level === 1 && data.headings.slice(0, n).some((y) => y.level === 1) ? 'More than one H1. Use H2 here.' : '';
    prev = x.level;
    const li = h('li', {}, h('span', { class: 'tag' }, 'H' + x.level), x.text || '(empty)', bad && h('span', { class: 'sub warn' }, bad), x.added && h('span', { class: 'sub warn' }, 'Not in the original HTML. JavaScript or another extension may have added it.'), x.hidden && h('span', { class: 'sub' }, 'Hidden on this screen'));
    li.style.paddingLeft = (x.level - 1) * 12 + 'px';
    return li;
  });
  $('p-content').replaceChildren(
    stats([[data.wordCount, 'main words'], [data.pageWords, 'whole page'], [data.headings.length, 'headings']]),
    h('p', { class: 'fine' }, 'The whole page includes the menu, footer and widgets, and many tools show that number. Rankuva uses the main words.'),
    fold('Headings (' + data.headings.length + ')', true, heads.length ? h('ul', { class: 'list' }, heads) : h('p', {}, 'No headings were found.'),
      heads.length ? h('div', { class: 'buttons' }, h('button', { type: 'button', onclick: () => copy(data.headings.map((x) => '  '.repeat(x.level - 1) + 'H' + x.level + ': ' + (x.text || '(empty)')).join('\n'), 'Headings') }, 'Copy headings'),
        h('button', { type: 'button', onclick: () => download('headings', [['Level', 'Heading', 'Words'], ...data.headings.map((x) => ['H' + x.level, x.text, x.text ? x.text.split(/\s+/).length : 0])]) }, 'Download headings (CSV)')) : ''),
    fold('Most used phrases', true, phrases()));
}
function renderImages() {
  const I = data.images, noAlt = I.filter((i) => i.alt === null && !i.decorative), empty = I.filter((i) => i.alt !== null && !i.alt.trim()), broken = I.filter((i) => i.broken), big = I.filter((i) => i.big), bare = I.filter((i) => i.noSize), waiting = I.filter((i) => i.waiting).length;
  if (!I.length) return $('p-images').replaceChildren(h('p', {}, 'No images were found on this page.'));
  const list = (name, items, none, open, help, make = imageRow) => fold(name + ' (' + items.length + ')', open && items.length > 0 && items.length < 15, items.length ? [help && h('p', { class: 'fine' }, help), ...long(items, make, 200)] : h('p', {}, none));
  $('p-images').replaceChildren(
    stats([[I.length, 'images'], [noAlt.length, 'missing alt', noAlt.length ? 'warn' : 'pass'], [empty.length, 'empty alt'], [broken.length, 'broken', broken.length ? 'fail' : 'pass'], [big.length, 'oversized', big.length ? 'warn' : 'pass'], [bare.length, 'no size set', bare.length ? 'warn' : 'pass']]),
    waiting ? h('p', { class: 'fine' }, icon('warn'), ' ' + (waiting === 1 ? '1 image has' : waiting + ' images have') + ' not loaded yet. Scroll down the page to the end, then click Scan again.') : '',
    list('Missing alt text', noAlt, 'None. Every image has an alt attribute.', true, 'Google and people who use screen readers cannot tell what these images show. Fix: describe each image in a few words. If it is only decoration, use alt="".'),
    fold('Empty alt text (' + empty.length + ')', false, h('p', { class: 'fine' }, 'Empty alt text is correct for decoration. Images that show something useful need a description.'), empty.length ? long(empty, imageRow, 200) : h('p', {}, 'None found.')),
    list('Broken images', broken, 'None found.', true, 'Visitors do not see these images. Fix: correct the image address, or upload the image again.'),
    list('Oversized images', big, 'None found.', true, 'These files are at least 3 times wider than the space they fill, so they slow the page down. Fix: upload a smaller version, about twice the shown width, so it stays sharp on phones.', (i) => imageRow(i, true)),
    fold('No width and height (' + bare.length + ')', false, h('p', { class: 'fine' }, 'Without a size, the text can jump while the image loads. Fix: add width and height to the image tag. Images from review and social widgets are not listed, because you cannot edit them.'), bare.length ? long(bare, imageRow, 200) : h('p', {}, 'None. Every image has a set size.')),
    list('All images', I, '', false),
    csvButton('Download images (CSV)', imagesCsv));
}
function renderLinks() {
  const L = data.links, kind = (k) => L.filter((l) => l.kind === k);
  const web = L.filter((l) => ['internal', 'external'].includes(l.kind));
  const row = (l) => h('li', {}, l.text ? h('span', {}, l.text) : h('span', { class: 'warn' }, '(no text)'), l.nofollow && h('span', { class: 'sub' }, 'nofollow'), h('span', { class: 'sub' }, link(l.href)));
  const issueRow = (l) => h('li', {}, h('b', {}, l.text || '(no text)'),
    h('span', { class: 'sub' }, 'Opens: ', isWeb(l.href) ? link(l.href, C.shortUrl(l.href)) : l.href || 'nothing'),
    l.hint && h('span', { class: 'sub' }, 'Find it: ' + l.hint));
  // Say what is wrong and how to fix it once, then list the links.
  const issueGroup = (type) => {
    const some = issues.filter((l) => C.linkIssue(l) === type);
    if (!some.length) return '';
    const help = C.linkHelp(some[0]);
    return h('div', { class: 'issue' }, h('div', { class: 'why' }, level(type + ' (' + some.length + ')', 'warn'), h('p', {}, help.why), h('p', {}, h('b', {}, 'Fix: '), help.fix)), ...long(some, issueRow));
  };
  const issues = L.filter(C.linkIssue), unique = new Set(web.map((l) => l.href.split('#')[0])).size;
  const nofollow = web.filter((l) => l.nofollow);
  $('p-links').replaceChildren(
    stats([[web.length, 'total'], [unique, 'unique'], [kind('internal').length, 'internal'], [kind('external').length, 'external'], [nofollow.length, 'nofollow'], [issues.length, 'to check', issues.length ? 'warn' : 'pass']]),
    fold('Needs attention (' + issues.length + ')', issues.length > 0, issues.length ? ['No address', 'No text', 'Weak text'].map(issueGroup) : h('p', {}, 'No empty or weak links were found.')),
    fold('Internal links (' + kind('internal').length + ')', false, long(kind('internal'), row)),
    fold('External links (' + kind('external').length + ')', false, long(kind('external'), row)),
    L.length ? csvButton('Download links (CSV)', linksCsv) : '');
}
const pair = (k, v) => h('li', {}, h('b', {}, k), h('span', { class: 'sub' }, v || 'Not set'));
const google = (text, u) => h('button', { type: 'button', onclick: () => chrome.tabs.create({ url: u + encodeURIComponent(data.url) }) }, text);
const tagDetails = () => {
  const rt = data.robotsTxt;
  return [['Canonical', data.canonicals.join(', ')], ['Robots tag', robotsText(data.robots.join(', ')) || 'Not set, so indexing is allowed'], ['X-Robots-Tag header', robotsText(data.xRobots)],
    ['robots.txt', !rt ? 'Could not be read' : rt.body ? 'Found' : rt.status >= 500 ? 'Server error ' + rt.status : 'Not found, so nothing is blocked'], ['Sitemap', data.sitemaps.join(', ') || 'Not found'],
    ['Page language', data.lang], ['Viewport', data.viewport], ...data.hreflang.map((x) => ['hreflang ' + x.lang, x.href])].map(([k, v]) => [k, v || 'Not set']);
};
function renderTech() {
  const tech = ['index', 'canonical', 'https', 'viewport', 'js', 'sitemap', 'lang', 'hreflang'].map((id) => result.checks.find((c) => c.id === id)).filter(Boolean);
  $('p-tech').replaceChildren(h('h2', {}, 'Technical checks'), h('div', {}, tech.map(item)),
    h('h2', {}, 'Tag details'), h('ul', { class: 'list' }, tagDetails().map(([k, v]) => pair(k, v))));
}

// ---------- Speed ----------
const METRICS = [['lcp', 'Largest Contentful Paint (LCP)', 'When the biggest item on the first screen appeared.'], ['cls', 'Cumulative Layout Shift (CLS)', 'How much the page jumped around.'], ['fcp', 'First Contentful Paint (FCP)', 'When the first text or image appeared.'], ['ttfb', 'Server response (TTFB)', 'How long the server took to answer.']];
const SAY = { lcp: ['2.5 s', '4 s'], cls: ['0.1', '0.25'], fcp: ['1.8 s', '3 s'], ttfb: ['0.8 s', '1.8 s'] };
const speedText = (k, v) => v === null || v === undefined ? k === 'ttfb' ? 'Not measured, because Chrome used a saved copy' : 'Not measured' : k === 'cls' ? String(Math.round(v * 100) / 100) : (v / 1000).toFixed(v < 1000 ? 2 : 1) + ' s';
function renderSpeed() {
  const S = data.speed, limit = { lcp: [2500, 4000], cls: [0.1, 0.25], fcp: [1800, 3000], ttfb: [800, 1800] };
  const row = ([k, name, what]) => {
    const v = S[k], st = C.speedStatus(k, v), [a, b] = limit[k];
    const dot = h('u');
    if (v !== null) dot.style.left = Math.min(98, v <= a ? v / a * 33 : v <= b ? 33.5 + (v - a) / (b - a) * 33 : 67 + (v - b) / b * 33) + '%';
    return h('div', { class: 'metric' }, h('div', {}, h('b', {}, name), v !== null && level({ pass: 'Good', warn: 'Needs work', fail: 'Slow', info: '' }[k === 'cls' && st === 'fail' ? 'warn' : st], st), h('strong', { class: st }, speedText(k, v))),
      v !== null && h('div', { class: 'scale' }, h('i'), h('i'), h('i'), dot), h('p', {}, what + ' Good is up to ' + SAY[k][0] + '.'));
  };
  const it = S.item, js = S.blocking.filter((x) => x.type !== 'CSS'), css = S.blocking.filter((x) => x.type === 'CSS');
  const file = (x) => h('li', {}, h('span', { class: 'tag' }, x.type === 'CSS' ? 'CSS' : 'JS'), link(x.src, C.shortUrl(x.src, 95)));
  $('p-speed').replaceChildren(h('h2', {}, 'Page speed'),
    h('p', { class: 'fine' }, 'Measured on your computer for this one visit. It is not a Google score, and it does not change the Rankuva score. Your internet connection and saved files change the numbers.'),
    S.hidden || data.moved ? h('p', { class: 'fine' }, icon('warn'), S.hidden ? ' This page loaded in a background tab, so the numbers can be too high. Reload the page while you look at it, then click Scan again.' : ' This site changed pages without reloading, so the numbers belong to the first page. Reload the page, then click Scan again.') : '',
    h('div', {}, METRICS.map(row)),
    it ? h('div', {}, h('h2', {}, 'The biggest item'), h('p', {}, it.src ? link(it.src, C.shortUrl(it.src, 95)) : it.text ? '"' + it.text + '"' : '<' + it.tag + '>'),
      it.lazy ? h('p', { class: 'found' }, icon('warn'), ' This image is set to load late (loading="lazy"). Remove that from the first big image, so it appears faster.') : h('p', { class: 'found' }, it.src ? 'To improve LCP, make this image smaller in file size and load it early.' : 'This is text. To improve LCP, load fonts and CSS faster.')) : '',
    h('h2', {}, 'Files that hold up the page (' + S.blocking.length + ')'),
    S.blocking.length ? h('div', {}, h('p', { class: 'fine' }, 'The browser waits for these files before it shows anything: ' + js.length + ' JavaScript and ' + css.length + ' CSS. Ask your developer to defer the scripts that are not needed at the start.'), long([...js, ...css], file, 60)) : h('p', {}, 'None. Nothing blocks the first view of the page.'),
    h('h2', {}, 'Test with Google'), h('p', { class: 'fine' }, 'This opens Google\'s own tool and sends it this page\'s address.'), h('div', { class: 'buttons' }, google('PageSpeed Insights', 'https://pagespeed.web.dev/analysis?url=')));
}

// ---------- Schema ----------
function renderSchema() {
  const items = C.schemaReport(data.schema.items, data.url), bad = items.filter((x) => x.missing.length), E = data.schema.errors;
  const line = (list, st) => h('ul', { class: 'miss' }, list.map((p) => h('li', {}, icon(st), ' ' + p)));
  const show = (x) => fold(h('span', {}, x.types.join(', '), x.missing.length ? level(plural(x.missing.length, 'required field') + ' missing', 'fail') : x.optional.length ? level(plural(x.optional.length, 'optional field') + ' missing', 'info') : x.rule ? level('Complete', 'pass') : ''), x.missing.length > 0,
    x.name && h('p', { class: 'found' }, x.name),
    x.missing.length ? h('div', {}, h('b', {}, 'Required by Google, but missing'), line(x.missing, 'fail')) : '',
    x.optional.length ? h('div', {}, h('b', {}, 'Optional'), h('p', { class: 'fine' }, 'Google recommends these, but the schema works without them.'), line(x.optional, 'info')) : '',
    !x.rule ? h('p', { class: 'fine' }, 'Google has no rich result with fixed fields for this type, so there is nothing to check.') : '',
    x.note && h('p', { class: 'fine' }, x.note),
    h('div', { class: 'buttons' }, h('button', { type: 'button', onclick: () => copy(x.json, 'Schema') }, x.format === 'JSON-LD' ? 'Copy code' : 'Copy as JSON')), h('pre', { class: 'code' }, x.json));
  $('p-schema').replaceChildren(h('h2', {}, 'Schema'),
    stats([[items.length, 'found'], [bad.length, 'missing required fields', bad.length ? 'fail' : 'pass'], [E.length, 'code errors', E.length ? 'fail' : 'pass']]),
    ...E.map((e) => h('p', { class: 'fine' }, icon('fail'), ' Code error: ' + e)),
    items.length ? h('div', {}, items.map(show)) : h('p', { class: 'fine' }, 'No schema was found. It is optional, but it can help you get rich results. A local business should add LocalBusiness schema with its name, address and phone.'),
    h('p', { class: 'fine' }, 'Schema with the same @id is joined, the way Google reads it.'),
    h('div', { class: 'buttons' }, google('Test with Google', 'https://search.google.com/test/rich-results?url=')));
}

// ---------- Local ----------
function renderLocal() {
  const R = result.local, L = data.local;
  $('place').placeholder = R && !R.typed && R.places.length ? 'Found: ' + R.places.slice(0, 3).join(', ') : 'e.g. Springfield';
  const yes = (on, text) => h('span', { class: on ? 'pass' : 'none' }, (on ? '✓ ' : '– ') + text);
  const row = (name, value, ...more) => h('div', {}, h('dt', {}, name), h('dd', {}, value, ...more));
  const both = (w) => h('span', { class: 'src' }, yes(w === 'both' || w === 'page', 'On the page'), yes(w === 'both' || w === 'schema', 'In the schema'));
  const checks = result.checks.filter((c) => c.area === 'Local');
  const box = [];
  if (!R.isLocal) box.push(h('p', { class: 'fine' }, 'This page does not look like a local business page, so Rankuva gives no local warnings. That is fine if the business does not serve one area.'));
  if (R.spots.length) box.push(h('h2', {}, 'Location in the main places'), h('p', { class: 'fine' }, 'Looking for: ' + R.places.slice(0, 6).join(', ') + (R.places.length > 6 ? ' and ' + (R.places.length - 6) + ' more' : '') + '. Short forms such as NYC and TX count too.'), h('dl', { class: 'facts' }, R.spots.map((x) => row(x.name, h('span', {}, icon(x.found ? 'pass' : 'warn'), x.found ? ' ' + x.found : ' No location')))));
  if (checks.length) box.push(h('h2', {}, 'Local checks'), h('div', {}, checks.map(item)));
  box.push(h('h2', {}, 'Business details'), h('dl', { class: 'facts' },
    R.rows.map((x) => row(x.label, x.value || h('span', { class: 'info' }, 'Not found'), x.value ? both(x.where) : '', x.as ? h('p', { class: 'hint' }, 'The page says "' + x.as + '".') : x.id === 'address' && !x.value ? h('p', { class: 'hint' }, 'This is fine if you work at the customer\'s place and hide your address.') : '')),
    row('Schema type', L.business ? L.type || 'LocalBusiness' : L.organization ? 'Organization only' : 'Not found'),
    L.area.length ? row('Area served', L.area.join(', ')) : ''));
  box.push(h('h2', {}, 'Google Maps and profiles'), h('dl', { class: 'facts' },
    row('Map', L.mapEmbed ? 'Map on the page' : L.mapLink ? link(L.mapLink, 'Link to Google Maps') : h('span', { class: 'info' }, 'Not found')),
    row('Review link', L.review ? link(L.review, 'Google review link') : h('span', { class: 'info' }, 'Not found')),
    L.profiles.map((x) => row(x.name, link(x.page || x.schema, C.shortUrl(x.page || x.schema, 60)), both(x.page && x.schema ? 'both' : x.page ? 'page' : 'schema')))));
  $('local').replaceChildren(...box);
}

// ---------- Social ----------
let picSize = {};
function renderSocial() {
  const S = data.social, host = new URL(data.url).hostname.replace(/^www\./, '');
  const fb = { t: S['og:title'] || data.title, d: S['og:description'] || data.description, i: S['og:image'] }, x = { t: S['twitter:title'] || fb.t, d: S['twitter:description'] || fb.d, i: S['twitter:image'] || fb.i };
  const note = h('p', { class: 'found' });
  // The sizes come from the real picture, so the tags cannot be wrong about it.
  const tell = () => {
    const z = picSize[fb.i];
    if (!fb.i) return note.replaceChildren(icon('warn'), ' No sharing image is set (og:image). Add one of 1200 × 630 px.');
    if (!z) return note.replaceChildren('Checking the image size…');
    if (!z.w) return note.replaceChildren(icon('fail'), ' The sharing image did not load.');
    const say = C.shareImage(z.w, z.h);
    note.replaceChildren(icon(say.status), ' ' + say.text);
  };
  const card = (o) => {
    const pic = h('div', { class: 'pic' }, 'No image');
    if (isWeb(o.i || '')) {
      const img = h('img', { alt: '', referrerPolicy: 'no-referrer' });
      img.onload = () => { picSize[o.i] = { w: img.naturalWidth, h: img.naturalHeight }; tell(); };
      img.onerror = () => { picSize[o.i] = { w: 0, h: 0 }; pic.replaceChildren('The image did not load'); tell(); };
      pic.replaceChildren(img);
      // The picture loads only when this tab is open.
      img.dataset.src = o.i;
    }
    return h('div', { class: 'card' }, pic, h('div', { class: 'in' }, h('small', {}, host), h('strong', {}, o.t || 'No title'), h('p', {}, o.d)));
  };
  const check = result.checks.find((c) => c.id === 'social');
  tell();
  $('p-social').replaceChildren(h('h2', {}, 'Facebook and LinkedIn'), card(fb), note, h('h2', {}, 'X (Twitter)'), card(x), h('p', { class: 'fine' }, 'Approximate previews. Each network can show the link a little differently.'),
    h('div', {}, item(check)), h('h2', {}, 'Tags'), h('ul', { class: 'list' }, Object.entries(S).map(([k, v]) => pair(k, v))));
  if (!$('p-social').hidden) loadPics();
}
function loadPics() { $('p-social').querySelectorAll('img[data-src]').forEach((i) => { i.src = i.dataset.src; delete i.dataset.src; }); }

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
  const name = (i) => imageName(i.src);
  const url = (u) => isWeb(u) ? u : '';
  const group = (title, list, head) => {
    const map = new Map();
    list.forEach((x) => { const k = x.text + '|' + x.note + '|' + (x.url || '') + '|' + (x.cells || ''); if (map.has(k)) map.get(k).times++; else map.set(k, { ...x, times: 1 }); });
    const all = [...map.values()];
    return { head, title: title + ' (' + list.length + ')', items: all.slice(0, 300), more: Math.max(0, all.length - 300) };
  };
  const img = data.images, L = data.links;
  const issue = (...names) => L.filter((l) => names.includes(C.linkIssue(l)));
  let prev = 0;
  const skips = [];
  data.headings.forEach((x) => { if (prev && x.level > prev + 1) skips.push({ text: x.text ? x.text.slice(0, 160) + (x.text.length > 160 ? '…' : '') : '(empty heading)', note: 'H' + prev + ' to H' + x.level }); prev = x.level; });
  const h1 = data.headings.filter((x) => x.level === 1);
  return [
    group('H1 headings', h1.length > 1 && result.checks.some((c) => c.id === 'h1' && c.status !== 'pass') ? h1.map((x) => ({ text: x.text || '(empty)', note: [x.added && 'Not in the original HTML', x.hidden && 'Hidden on this screen'].filter(Boolean).join(', ') })) : []),
    group('Skipped heading levels', skips),
    group('Images without alt text', img.filter((i) => i.alt === null && !i.decorative).map((i) => ({ text: name(i), note: '', url: url(i.src) }))),
    group('Broken images', img.filter((i) => i.broken).map((i) => ({ text: name(i), note: '', url: url(i.src) }))),
    group('Oversized images', img.filter((i) => i.big).map((i) => ({ text: name(i), note: '', cells: [i.w + ' px', i.shown + ' px', 'about ' + C.goodWidth(i) + ' px'], url: url(i.src) })), ['Image', 'Width now', 'Shown at', 'Better width']),
    group('Images without width and height', img.filter((i) => i.noSize).map((i) => ({ text: name(i), note: '', url: url(i.src) }))),
    group('Links without text or address', issue('No address', 'No text').map((l) => ({ text: l.text || '(no text)', note: [l.kind === 'empty' ? 'Address: ' + shortUrl(l.href) : shortUrl(l.href), l.hint && 'Find it: ' + l.hint].filter(Boolean).join(', ') }))),
    group('Links with weak text', issue('Weak text').map((l) => ({ text: l.text, note: shortUrl(l.href), url: url(l.href) }))),
    group('Schema errors', data.schema.errors.map((e) => ({ text: e, note: '' }))),
    group('Schema with missing required fields', (result.stale ? [] : C.schemaReport(data.schema.items, data.url)).filter((x) => x.missing.length).map((x) => ({ text: x.types.join(', ') + (x.name ? ': ' + x.name : ''), note: 'Missing: ' + x.missing.join(', ') })))
  ].filter((g) => g.items.length);
}
// The end of a file address says most, so cut the start and leave out the version number.
function fileName(u) {
  const s = C.shortUrl(u.split('?')[0], 400);
  return s.length > 88 ? '…' + s.slice(-87) : s;
}
// Everything Rankuva found on the page, for the second half of the report.
function details() {
  const L = data.links, S = data.speed, web = (k) => L.filter((l) => l.kind === k), loc = data.local;
  // The same link or image often appears many times, so list it once with a count.
  const cutText = (t, max) => t.length > max ? t.slice(0, max).trim() + '…' : t;
  const once = (list, key, max) => {
    const map = new Map();
    list.forEach((x) => { const k = key(x); if (map.has(k)) map.get(k).times++; else map.set(k, { ...x, times: 1 }); });
    const all = [...map.values()];
    return { total: list.length, items: all.slice(0, max), more: Math.max(0, all.length - max) };
  };
  // One row for each address, with all the texts that link to it. Internal links do not need the domain.
  const hostOf = (u) => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return ''; } };
  const byAddress = (list, max, own) => {
    const map = new Map();
    list.forEach((l) => {
      const k = l.href.split('#')[0] || l.href, x = map.get(k) || { texts: [], url: isWeb(k) ? k : '', short: own && hostOf(k) === hostOf(data.url) ? C.shortUrl(k, 200).replace(/^[^/]+(?=\/)/, '') : C.shortUrl(k), nofollow: true, times: 0 };
      const t = cutText(l.text, 70) || '(no text)';
      if (!x.texts.includes(t)) x.texts.push(t);
      if (!l.nofollow) x.nofollow = false;
      x.times++;
      map.set(k, x);
    });
    const all = [...map.values()].map(({ texts, ...x }) => ({ ...x, text: texts.slice(0, 4).join(' | ') + (texts.length > 4 ? ' and ' + (texts.length - 4) + ' more' : '') }));
    return { total: list.length, unique: all.length, items: all.slice(0, max), more: Math.max(0, all.length - max) };
  };
  const inText = web('internal').filter((l) => l.content);
  return {
    headings: data.headings.slice(0, 400).map((x) => ({ level: x.level, text: x.text ? cutText(x.text, 160) : '(empty)' })),
    phrases: [C.topPhrases(data.ownText || data.text, 2), C.topPhrases(data.ownText || data.text, 3)],
    widgetImages: data.images.filter((i) => i.widget).length,
    images: once(data.images.filter((i) => !i.widget).map((i) => ({ name: imageName(i.src), url: isWeb(i.src) ? i.src : '', alt: i.alt ? cutText(i.alt, 125) + (i.alt.length > 125 ? ' (' + i.alt.length + ' characters)' : '') : i.alt === null && !i.decorative ? 'No alt text' : 'Empty (decoration)', noAlt: i.alt === null && !i.decorative, size: i.w ? i.w + ' × ' + i.h : i.waiting ? 'Not loaded' : i.shown ? 'Unknown' : 'Hidden, not loaded' })), (x) => x.url + '|' + x.alt, 300),
    links: { inside: byAddress(inText, 200, true), outside: byAddress(web('external'), 200), menu: web('internal').length - inText.length, nofollow: L.filter((l) => l.nofollow && ['internal', 'external'].includes(l.kind)).length },
    schema: C.schemaReport(data.schema.items, data.url).slice(0, 40).map((x) => {
      let fields;
      try { fields = Object.entries(JSON.parse(x.json)).filter(([k]) => x.props.includes(k)).map(([k, v]) => { const t = C.schemaValue(v); return [k, t.length > 420 ? t.slice(0, 420) + '…' : t]; }); } catch { fields = [['Fields', x.props.join(', ')]]; }
      return { types: x.types.join(', '), name: x.name, rule: !!x.rule, missing: x.missing, optional: x.optional, note: x.note, fields };
    }),
    schemaErrors: data.schema.errors,
    social: data.social,
    speed: S && !S.hidden && !data.moved ? { item: S.item, blocking: S.blocking.slice(0, 60).map((x) => ({ type: x.type, url: isWeb(x.src) ? x.src : '', short: fileName(x.src) })) } : null,
    profiles: loc.profiles.map((x) => ({ name: x.name, url: x.page || x.schema })), map: loc.mapEmbed ? 'Map on the page' : loc.mapLink ? 'Link to Google Maps' : '', review: loc.review, area: loc.area,
    tags: tagDetails()
  };
}
function decodeURIComponentSafe(s) { try { return decodeURIComponent(s); } catch { return s; } }
async function openReport(full) {
  await saveBrand();
  const id = 'report_' + Date.now();
  const old = Object.keys(await chrome.storage.session.get(null)).filter((k) => k.startsWith('report_')).sort().slice(0, -4);
  await chrome.storage.session.remove(old);
  await chrome.storage.session.set({ [id]: { brand, client: $('r-client').value.trim(), note: $('r-note').value.trim(), keyword: $('keyword').value.trim(), date: Date.now(),
    url: data.url, moved: data.moved, stale: result.stale, title: data.title, description: data.description, newTitle: $('new-title').value.trim(), newDescription: $('new-desc').value.trim(),
    facts: { levels: [1, 2, 3, 4, 5, 6].map((n) => data.headings.filter((x) => x.level === n).length), words: data.wordCount, images: data.images.length, internal: data.links.filter((l) => l.kind === 'internal').length, external: data.links.filter((l) => l.kind === 'external').length },
    local: result.local && result.local.isLocal && !result.stale ? { rows: result.local.rows.map((x) => ({ label: x.label, value: x.value, where: x.where, as: x.as })), spots: result.local.spots } : null,
    noSpeed: !data.speed || data.speed.hidden ? 'Not measured, because the page opened in a background tab. Reload the page while you look at it, then scan again.' : data.moved ? 'Not measured, because this site changed pages without reloading. Reload the page, then scan again.' : '',
    speed: data.speed && !data.speed.hidden && !data.moved ? METRICS.map(([k, name]) => ({ name, value: speedText(k, data.speed[k]), status: C.speedStatus(k, data.speed[k]) })).filter((x, i, all) => all.some((y) => y.status !== 'info')) : [],
    evidence: evidence(), full: full ? details() : null, more: result.more, score: result.score, checks: result.checks, top: result.top, topTitle: result.topTitle, index: result.index } });
  chrome.tabs.create({ url: chrome.runtime.getURL('report.html') + '?id=' + id });
}
$('open-report').onclick = () => openReport(false);
$('open-full').onclick = () => openReport(true);

// ---------- Remember what was typed (until Chrome closes) ----------
async function getDrafts() { return (await chrome.storage.session.get('drafts')).drafts || {}; }
async function saveDraft() {
  const url = data.url, title = $('new-title').value, desc = $('new-desc').value;
  const drafts = await getDrafts();
  delete drafts[url];
  if (title !== data.title || desc !== data.description) drafts[url] = { title, desc };
  await chrome.storage.session.set({ drafts: Object.fromEntries(Object.entries(drafts).slice(-20)) });
}
function showKeywordOffer() {
  const offer = $('keyword-again');
  offer.hidden = !lastKeyword || !!$('keyword').value.trim();
  offer.textContent = 'Use "' + (lastKeyword.length > 40 ? lastKeyword.slice(0, 40) + '…' : lastKeyword) + '" again';
}
$('keyword-again').onclick = () => { $('keyword').value = lastKeyword; keywords[keywordPage] = lastKeyword; showKeywordOffer(); saveForm(); render(); };
$('keyword').addEventListener('input', () => { const k = $('keyword').value.trim(); if (k) keywords[keywordPage] = k; else delete keywords[keywordPage]; showKeywordOffer(); });
const saveForm = () => chrome.storage.session.set({ form: { keywordPage, lastKeyword, keywords, keyword: $('keyword').value, place: $('place').value, placeSite, client: $('r-client').value, note: $('r-note').value } });
['keyword', 'place', 'r-client', 'r-note'].forEach((id) => $(id).addEventListener('input', saveForm));

// "Keep open" moves Rankuva from the pop-up to Chrome's side panel.
async function keepOpen() {
  const opening = chrome.sidePanel.open({ windowId });
  await Promise.all([opening, chrome.storage.session.set({ ['scan_' + windowId]: { tabId, at: Date.now() } })]);
  window.close();
}
$('keep').onclick = keepOpen; $('logo-keep').onclick = keepOpen;

// ---------- Events ----------
$('kw-form').addEventListener('submit', (e) => { e.preventDefault(); render(); });
$('keyword').addEventListener('change', () => { if (data) render(); });
$('place-form').addEventListener('submit', (e) => { e.preventDefault(); render(); });
$('place').addEventListener('change', () => { if (data) render(); });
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
  const lines = ['Rankuva: ' + data.url, 'Score: ' + result.score + '/100', $('index-answer').querySelector('strong').textContent + '. ' + $('index-answer').querySelector('p').textContent];
  if ($('keyword').value.trim()) lines.push('Keyword: ' + $('keyword').value.trim());
  if (result.top.length) lines.push('', result.topTitle, ...result.top.map((c, i) => (i + 1) + '. ' + c.name + ': ' + c.found + ' ' + c.fix));
  lines.push('', 'All checks', ...result.checks.map((c) => '[' + WORD[c.status] + '] ' + c.name + ': ' + c.found));
  copy(lines.join('\n'), 'Results');
};
$('rescan').onclick = () => scan(tabId);
const tabs = [...document.querySelectorAll('[role=tab]')];
function openTab(t) {
  tabs.forEach((x) => { const on = x === t; x.setAttribute('aria-selected', on); x.tabIndex = on ? 0 : -1; $(x.getAttribute('aria-controls')).hidden = !on; });
  scrollTo(0, 0); $('views').scrollTop = 0;
  if (t.id === 't-social') loadPics();
}
tabs.forEach((t, i) => {
  t.onclick = () => openTab(t);
  t.onkeydown = (e) => { const d = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: 1, ArrowUp: -1 }[e.key]; if (d) { e.preventDefault(); const x = tabs[(i + d + tabs.length) % tabs.length]; openTab(x); x.focus(); } };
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
  $('keyword').value = form.keyword || ''; $('place').value = form.place || ''; placeSite = form.placeSite || ''; keywordPage = form.keywordPage || ''; lastKeyword = form.lastKeyword || ''; keywords = form.keywords || {}; $('r-client').value = form.client || ''; $('r-note').value = form.note || '';
  if (POPUP) {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    tabId = tab.id;
    // If the side panel is already open, update it instead of showing a second Rankuva.
    const taken = await chrome.runtime.sendMessage({ scanTab: tabId, inWindow: windowId }).catch(() => null);
    if (taken) { window.close(); return; }
    scan(tabId);
    return;
  }
  const s = (await chrome.storage.session.get('scan_' + windowId))['scan_' + windowId];
  if (s && !scanNo && Date.now() - s.at < 15000) scan(s.tabId);
})();
