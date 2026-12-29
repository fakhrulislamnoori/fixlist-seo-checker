// Run with: node --test tests/checks.test.js
const test = require('node:test');
const assert = require('node:assert');
const C = require('../extension/checks.js');

const base = () => ({
  url: 'https://example.com/kitchen-remodeling/', status: 200, title: 'Kitchen Remodeling Services | Example Contractor', titleCount: 1,
  description: 'x'.repeat(130), descriptionCount: 1, canonicals: ['https://example.com/kitchen-remodeling'], robots: [], xRobots: '',
  robotsTxt: { status: 200, body: '' }, sitemaps: ['https://example.com/sitemap.xml'], raw: { words: 600, robots: [] }, lang: 'en', viewport: 'width=device-width',
  hreflang: [], headings: [{ level: 1, text: 'Kitchen Remodeling' }, { level: 2, text: 'Why us' }], links: [
    { href: 'https://example.com/a', text: 'Bathroom remodeling', kind: 'internal', content: true }, { href: 'https://example.org/', text: 'City office', kind: 'external', content: true }],
  images: [], schema: { types: ['Service'], errors: [] }, social: { 'og:title': 'a', 'og:description': 'b', 'og:image': 'c' }, wordCount: 600, text: 'kitchen remodeling '.repeat(3), intro: 'We offer kitchen remodeling' });
const status = (d, id, kw) => C.runChecks(d, kw).checks.find((c) => c.id === id).status;

test('a good page scores 100', () => { const r = C.runChecks(base(), ''); assert.equal(r.score, 100, JSON.stringify(r.top)); assert.equal(r.top.length, 0); });
test('title limits: 30 characters at least, and 600 px wide at most', () => {
  for (const [len, want] of [[0, 'fail'], [29, 'warn'], [30, 'pass'], [61, 'pass'], [70, 'warn']]) assert.equal(status({ ...base(), title: 'x'.repeat(len) }, 'title'), want, 'length ' + len);
  const score = (len, titleWidth) => C.runChecks({ ...base(), title: 'x'.repeat(len), titleWidth }).score;
  assert.equal(score(61, 543), 100); assert.ok(score(58, 640) >= 97); assert.ok(score(20, 200) < 97); assert.ok(score(0, 0) < 90);
});
test('description limits are 120 to 155', () => {
  for (const [len, want] of [[0, 'fail'], [119, 'warn'], [120, 'pass'], [155, 'pass'], [156, 'warn']]) assert.equal(status({ ...base(), description: 'x'.repeat(len) }, 'desc'), want, 'length ' + len);
});
test('word count levels', () => { for (const [n, want] of [[299, 'fail'], [300, 'warn'], [499, 'warn'], [500, 'pass']]) assert.equal(status({ ...base(), wordCount: n }, 'words'), want); });
test('noindex caps the score at 30 and is the first fix', () => {
  const r = C.runChecks({ ...base(), robots: ['noindex, follow'] }, '');
  assert.equal(r.score, 30); assert.equal(r.top[0].id, 'index');
  assert.equal(C.runChecks({ ...base(), robots: ['index, max-snippet:-1'] }, '').index.ok, true);
});
test('X-Robots-Tag header', () => {
  assert.equal(C.headerNoindex('noindex'), true); assert.equal(C.headerNoindex('googlebot: noindex'), true);
  assert.equal(C.headerNoindex('otherbot: noindex, nofollow'), false); assert.equal(C.headerNoindex('max-snippet:-1, noindex'), true); assert.equal(C.headerNoindex(''), false);
});
test('robots.txt rules', () => {
  const a = (b, p) => C.robotsAllows(b, 'https://example.com' + p).allowed;
  assert.equal(a('User-agent: *\nDisallow: /private', '/private/x'), false);
  assert.equal(a('User-agent: *\nDisallow:', '/'), true);
  assert.equal(a('User-agent: *\nDisallow: /\n\nUser-agent: Googlebot\nAllow: /', '/x'), true);
  assert.equal(a('User-agent: *\nDisallow: /wp-admin/\nAllow: /wp-admin/admin-ajax.php', '/wp-admin/admin-ajax.php'), true);
  assert.equal(a('User-agent: *\nDisallow: /*.pdf$', '/a.pdf'), false); assert.equal(a('User-agent: *\nDisallow: /*.pdf$', '/a.pdf?x=1'), true);
  assert.equal(a('User-agent: bingbot\nUser-agent: *\nCrawl-delay: 5\nDisallow: /a', '/a'), false);
});
test('word count is a hint: a very low count ranks below a short title, and a missing canonical stays high', () => {
  const r = C.runChecks({ ...base(), wordCount: 120, title: 'Kitchen Remodeling', canonicals: [] });
  const level = (id) => r.checks.find((c) => c.id === id).level;
  assert.equal(level('words'), 'medium');
  assert.equal(level('canonical'), 'high');
  assert.equal(r.top[0].id, 'title');
  assert.ok(r.top.findIndex((c) => c.id === 'words') > 0);
});
test('the Google check searches for this exact page', () => {
  const q = (u) => new URL(C.googleCheckUrl(u)).searchParams.get('q');
  assert.equal(q('https://example.com/kitchen/?utm_source=x#top'), 'site:example.com/kitchen/');
  assert.equal(q('https://example.com/p?id=5&a=b'), 'site:example.com/p?id=5&a=b');
  assert.equal(q('https://example.com/'), 'site:example.com/');
});
test('top phrases stay inside a block, skip filler words and count correctly', () => {
  const t = 'Kitchen remodeling in Springfield\nCall us today. Kitchen remodeling costs less.\nWe offer kitchen remodeling costs in writing';
  assert.deepEqual(C.topPhrases(t, 2), [{ phrase: 'kitchen remodeling', count: 3 }, { phrase: 'remodeling costs', count: 2 }]);
  assert.deepEqual(C.topPhrases(t, 3), [{ phrase: 'kitchen remodeling costs', count: 2 }]);
  assert.deepEqual(C.topPhrases('new york\ncity\nnew york\ncity', 3), []);
});
test('CSV cells are quoted and cannot run as formulas', () => {
  assert.equal(C.toCsv([['a "b" c', '=1+1', null, 5]]), '\ufeff"a ""b"" c","' + "'" + '=1+1","","5"');
});
test('button links are never reported, links without an address are', () => {
  const link = (kind, text) => ({ href: '#', hint: '', text, kind, nofollow: false, content: false });
  const run = (...l) => C.runChecks({ ...base(), links: [...base().links, ...l] }).checks.find((c) => c.id === 'anchors');
  assert.equal(run(link('button', 'Go to top')).status, 'pass');
  assert.equal(run(link('button', '')).status, 'pass');
  assert.equal(run(link('empty', 'Our guide')).status, 'warn');
  assert.match(run(link('empty', 'Our guide')).fix, /real address/);
  assert.equal(run(link('external', ''), link('internal', 'Read more')).found, '1 link without text, 1 link with weak text such as "read more".');
  assert.match(run(link('external', '')).fix, /^Add text or an aria-label/);
  assert.doesNotMatch(run(link('internal', 'Read more')).fix, /real address/);
});
test('links in review widgets are not reported', () => {
  const l = { href: 'https://example.net/', text: 'Learn more', kind: 'external', nofollow: false, content: true };
  assert.equal(C.linkIssue(l), 'Weak text'); assert.equal(C.linkIssue({ ...l, widget: true }), '');
});
test('ten or more weak links cost more', () => {
  const run = (k) => C.runChecks({ ...base(), links: [...base().links, ...Array.from({ length: k }, (_, i) => ({ href: 'https://example.com/' + i, text: 'Read more', kind: 'internal', content: true }))] });
  assert.ok(run(12).score < run(9).score); assert.equal(run(9).score, run(1).score); assert.equal(run(12).topTitle, 'Small improvements');
});
test('all schema types are listed', () => {
  const r = C.runChecks({ ...base(), schema: { types: ['A', 'B', 'C', 'D', 'E', 'F', 'G'], errors: [] } });
  assert.equal(r.checks.find((c) => c.id === 'schema').found, 'Found: A, B, C, D, E, F, G.');
});
test('only low priority problems are called small improvements', () => {
  const skip = [...base().headings, { level: 4, text: 'Author' }];
  assert.equal(C.runChecks({ ...base(), headings: skip }).topTitle, 'Small improvements');
  assert.equal(C.runChecks({ ...base(), headings: skip, description: '' }).topTitle, 'Fix these first');
  assert.equal(C.runChecks(base()).topTitle, 'Nothing to fix');
});
test('report addresses are short and have no tracking parts', () => {
  assert.equal(C.shortUrl('https://www.google.com/search?q=Example+Co&biw=1920&bih=937&sxsrf=ALiC'), 'google.com/search?q=Example+Co');
  assert.equal(C.shortUrl('https://example.com/a/?id=5&utm_source=x'), 'example.com/a/?id=5');
  assert.equal(C.shortUrl('(empty)'), '(empty)'); assert.equal(C.shortUrl('https://example.com/' + 'a'.repeat(200)).length, 85);
});
test('close keyword matches: filler words and short forms', () => {
  const m = C.matchKeyword;
  assert.equal(m('A licensed general contractor serving all of NYC', 'General Contractor In NYC'), 'partial');
  assert.equal(m('General Contractor In New York City', 'General Contractor In NYC'), 'partial');
  assert.equal(m('NYC masonry contractor', 'Masonry Contractor In New York City'), 'partial');
  assert.equal(m('Stucco is an old exterior finish', 'What Is Stucco'), 'partial');
  assert.equal(m('Roof repair in Austin, Texas', 'roof repair austin tx'), 'partial');
  assert.equal(m('General construction services in NYC', 'General Contractor In NYC'), 'none');
  assert.equal(m('We are the best', 'stucco'), 'none'); assert.equal(m('this is what it is', 'what is stucco'), 'none');
});
test('a keyword that is not in the URL costs no points, and unloaded images are mentioned', () => {
  const r = C.runChecks({ ...base(), images: [{ src: 'a.jpg', alt: 'x', waiting: true }] }, 'wood flooring');
  assert.equal(r.checks.find((c) => c.id === 'kw-url').status, 'info');
  assert.match(r.checks.find((c) => c.id === 'big').found, /1 image had not loaded/);
});
test('keyword matching', () => {
  assert.equal(C.matchKeyword('Best Kitchen-Remodeling in town', 'kitchen remodeling'), 'exact');
  assert.equal(C.matchKeyword('Remodeling your kitchen', 'kitchen remodeling'), 'partial');
  assert.equal(C.matchKeyword('Kitchens', 'kitchen'), 'none');
  assert.equal(C.countKeyword('seo seo seo', 'seo'), 3);
  assert.equal(C.countKeyword("Contractor\u2019s café", "contractor's cafe"), 1);
  assert.equal(C.matchKeyword('চট্টগ্রামে এসইও সেবা', 'এসইও সেবা'), 'exact');
});
test('canonical', () => {
  assert.equal(status({ ...base(), canonicals: [] }, 'canonical'), 'warn'); assert.equal(status({ ...base(), canonicals: ['https://example.com/other'] }, 'canonical'), 'fail');
  assert.equal(status({ ...base(), url: base().url + '?utm_source=x' }, 'canonical'), 'pass'); assert.equal(status({ ...base(), url: base().url + '?color=red' }, 'canonical'), 'warn');
});
test('keyword checks appear only with a keyword', () => {
  assert.ok(!C.runChecks(base(), ' ').checks.some((c) => c.id.startsWith('kw-')));
  assert.equal(status(base(), 'kw-title', 'kitchen remodeling'), 'pass'); assert.equal(status(base(), 'kw-h2', 'kitchen remodeling'), 'fail'); assert.equal(status(base(), 'kw-url', 'kitchen remodeling'), 'pass');
});
test('an H1 added by another extension is explained', () => {
  const c = C.runChecks({ ...base(), headings: [{ level: 1, text: 'Real' }, { level: 1, text: 'Injected', added: true }] }, '').checks.find((x) => x.id === 'h1');
  assert.equal(c.status, 'warn'); assert.match(c.found, /not in the original HTML: "Injected"/);
});
