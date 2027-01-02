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
  assert.equal(m('General Contractor In New York City', 'General Contractor In NYC'), 'place');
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
  assert.equal(C.matchKeyword('Kitchens', 'kitchen'), 'plural');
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

test('schema: missing required and optional fields, and one of several is enough', () => {
  const x = (types, props) => C.schemaReport([{ types, props, json: '' }])[0];
  assert.deepEqual(x(['GeneralContractor', 'Organization'], ['name']).missing, ['address']);
  assert.equal(x(['GeneralContractor'], ['name', 'address', 'openingHours']).status, 'pass');
  assert.ok(!x(['LocalBusiness'], ['name', 'address', 'openingHours']).optional.some((p) => /openingHours/.test(p)));
  assert.deepEqual(x(['Product'], ['name']).missing, ['offers or review or aggregateRating']);
  assert.equal(x(['BlogPosting'], ['headline']).rule, 'Article'); assert.equal(x(['Organization'], []).status, 'pass');
  assert.equal(x(['OnlineStore'], ['name']).rule, ''); assert.equal(x(['ImageObject'], []).status, 'info');
  assert.match(x(['Plumber'], ['name', 'address', 'aggregateRating']).note, /stars/);
  const d = base(); d.schema.items = [{ types: ['Plumber'], props: ['name'], json: '' }];
  assert.equal(status(d, 'schema'), 'warn');
});
test('places: short forms are accepted, and small words are not places', () => {
  assert.equal(C.findPlace('#1 General Contractor In NYC', ['Brooklyn', 'NY']), 'NYC');
  assert.ok(C.findPlace('Contractor In New York City', ['Brooklyn']));
  assert.equal(C.findPlace('Roofing in Austin, TX', ['Dallas', 'TX']), 'TX');
  assert.equal(C.findPlace('Roofing in the city or near it', ['Portland', 'OR']), '');
  assert.equal(C.findPlace('We work in every home', ['Fishers', 'IN']), '');
  assert.ok(C.findPlace('Kitchens in Springfield, Illinois', ['IL']));
});
const local = (x) => ({ business: true, organization: false, type: 'GeneralContractor', article: false, name: { schema: 'Example Contractor', page: true }, phone: { schema: '+1 (555) 010-2030', links: ['+15550102030'], page: [] }, email: { schema: '', page: [] },
  address: { schema: '1 Main St, Springfield, IL', street: '1 Main St', city: 'Springfield', region: 'IL', zip: '', found: '', match: true }, hours: { schema: '', page: '' }, area: [], profiles: [], ...x });
test('local checks run only for a local business page', () => {
  assert.equal(C.runChecks(base(), '').checks.filter((c) => c.area === 'Local').length, 0);
  const d = { ...base(), local: local() };
  assert.equal(status(d, 'local-match'), 'pass'); assert.equal(status(d, 'local-phone'), 'pass'); assert.equal(status(d, 'local-place'), 'warn');
  d.title = 'Kitchen Remodeling in Springfield | Example'; d.headings[0].text = 'Springfield Kitchen Remodeling';
  assert.equal(status(d, 'local-place'), 'pass');
  assert.equal(status({ ...d, local: local({ phone: { schema: '555 999 0000', links: ['5550102030'], page: [] } }) }, 'local-match'), 'warn');
  assert.equal(status({ ...base(), local: local({ article: true }) }, 'local-place'), 'info');
  assert.equal(status({ ...base(), title: 'Roof Repair in Springfield', titles: ['Roof Repair in Springfield'], description: 'Roof repair in Springfield.', descriptions: ['Roof repair in Springfield.'], headings: [{ level: 1, text: 'Roof Repair in Springfield' }], local: local({ article: true }) }, 'local-place'), 'pass');
  assert.equal(C.goodWidth({ shown: 334 }), 670);
  assert.equal(C.runChecks({ ...base(), local: local() }, '', 'Chicago').local.spots[0].found, '');
});
test('speed levels follow Google\'s limits, and image size is a small warning', () => {
  assert.equal(C.speedStatus('lcp', 2500), 'pass'); assert.equal(C.speedStatus('lcp', 2501), 'warn'); assert.equal(C.speedStatus('cls', 0.3), 'fail'); assert.equal(C.speedStatus('fcp', null), 'info');
  const d = base(); d.images = [{ src: 'a', alt: 'a', noSize: true }];
  assert.equal(status(d, 'size'), 'warn'); assert.ok(C.runChecks(d, '').score >= 98);
});
test('an area such as "Dallas, TX" is found as Dallas', () => {
  const d = { ...base(), title: 'Roof Repair in Dallas', local: local({ area: ['Dallas, TX', 'The Colony, TX'] }) };
  const r = C.runChecks(d, '').local;
  assert.equal(r.spots[0].found, 'Dallas'); assert.deepEqual(r.places, ['Springfield', 'Dallas', 'The Colony', 'IL']);
});

test('each link problem says what is wrong and how to fix it', () => {
  const l = { widget: false, kind: 'internal', text: 'Read More', href: 'https://example.com/a' };
  const weak = C.linkHelp(l);
  assert.equal(weak.why, 'These words do not say what the link opens.');
  assert.ok(weak.fix);
  assert.equal(C.linkHelp({ ...l, text: '' }).type, 'No text');
  assert.equal(C.linkHelp({ ...l, kind: 'empty' }).type, 'No address');
  assert.equal(C.linkHelp({ ...l, text: 'Our roofing work' }), null);
});

test('schema values are written as readable lines', () => {
  assert.equal(C.schemaValue({ '@type': 'PostalAddress', streetAddress: '12 Main St', addressLocality: 'Springfield' }), 'PostalAddress: streetAddress 12 Main St, addressLocality Springfield');
  assert.equal(C.schemaValue({ '@id': 'https://example.com/#org' }), 'Linked to https://example.com/#org');
  assert.equal(C.schemaValue(['Monday', 'Tuesday']), 'Monday; Tuesday');
  assert.equal(C.schemaValue([{ '@type': 'Question', name: 'How long?', acceptedAnswer: { '@type': 'Answer', text: '<p>Two days.</p>' } }]), 'Question: How long?, acceptedAnswer Answer: text Two days.');
  assert.equal(C.schemaValue('Shampoo C1 &amp;#8211; 250ml'), 'Shampoo C1 – 250ml');
  assert.equal(C.shareImage(1200, 630).status, 'pass'); assert.equal(C.shareImage(300, 300).status, 'warn');
});

test('a business that serves whole countries does not need its city in the title', () => {
  const abroad = { ...base(), local: local({ area: ['United States', 'United Kingdom', 'Canada'] }) };
  assert.equal(status(abroad, 'local-place'), 'info');
  assert.equal(status({ ...base(), local: local({ area: ['Shelbyville'] }) }, 'local-place'), 'warn');
  assert.equal(C.runChecks(abroad, '', 'Springfield').checks.find((x) => x.id === 'local-place').status, 'warn');
});

test('the other form of a place name counts as the same keyword', () => {
  const kw = 'Roof Inspection in New York City';
  assert.equal(C.matchKeyword('Reliable Roof Inspection In NYC', kw), 'place');
  assert.equal(C.matchKeyword('Roof Inspection in New York City', kw), 'exact');
  assert.equal(C.matchKeyword('Roof inspection in New York City', 'roof inspection in nyc'), 'place');
  assert.equal(C.matchKeyword('Plumber in Dallas, TX', 'plumber in dallas texas'), 'place');
  assert.equal(C.matchKeyword('Roof and wall inspection in NYC', kw), 'partial');
  assert.equal(C.matchKeyword('Roof repair in our area', 'roof repair Indiana'), 'none');
  assert.equal(C.matchKeyword('CA', 'California'), 'none');
  const d = { ...base(), headings: [{ level: 1, text: 'Reliable Roof Inspection In NYC' }, { level: 2, text: 'Our Roof Inspection in NYC' }], text: 'We offer roof inspection in NYC. Book a roof inspection in New York City today.' };
  const c = (id) => C.runChecks(d, kw).checks.find((x) => x.id === id);
  assert.equal(c('kw-h1').status, 'pass');
  assert.equal(c('kw-h1').found, 'Found with "NYC" instead of "New York City".');
  assert.equal(c('kw-h2').status, 'pass');
  assert.equal(c('kw-count').found, 'Used 2 times in the main content. 1 of them with the other form of the place name.');
});

test('a plural is a warning, not a problem', () => {
  const kw = 'Roof Inspection in New York City';
  assert.equal(C.matchKeyword('Exceptional roof inspections in NYC by our team', kw), 'plural');
  assert.equal(C.matchKeyword('Roofing companies near you', 'roofing company'), 'plural');
  assert.equal(C.matchKeyword('Glass doors', 'glas door'), 'none');
  const d = { ...base(), intro: 'Exceptional roof inspections in NYC by our team.', text: 'Exceptional roof inspections in NYC by our team.' };
  const c = (id) => C.runChecks(d, kw).checks.find((x) => x.id === id);
  assert.equal(c('kw-intro').status, 'warn');
  assert.equal(c('kw-intro').found, 'Found as "roof inspections in nyc". That is close, but not the exact keyword.');
  assert.equal(c('kw-count').found, 'Used 0 times in the main content. The singular or plural form is there 1 time.');
});
test('words from different H1 headings do not count together', () => {
  const d = { ...base(), headings: [{ level: 1, text: 'How we work' }, { level: 1, text: 'Install a roof' }, { level: 1, text: 'New shingles' }] };
  assert.equal(status(d, 'kw-h1', 'how to install roof shingles'), 'fail');
});
test('the width decides for a Bangla description', () => {
  const text = 'গণতন্ত্র প্রতিষ্ঠার যুদ্ধ এখনো শেষ হয়নি উল্লেখ করে এই যুদ্ধের জন্য '.repeat(3);
  const d = (w) => ({ ...base(), description: text, descriptions: [text], descriptionCount: 1, descriptionWidth: w });
  assert.equal(status(d(940), 'desc'), 'pass'); assert.equal(status(d(1100), 'desc'), 'warn'); assert.equal(status(d(300), 'desc'), 'warn');
  assert.equal(C.descriptionFit('A normal English description', 940), '');
});

test('a hidden copy of the H1 for phones is fine', () => {
  const h = (text, hidden) => ({ level: 1, text, hidden });
  const d = (headings) => ({ ...base(), headings });
  assert.equal(status(d([h('Dark Roast Coffee', true), h('Dark Roast Coffee', false)]), 'h1'), 'pass');
  assert.equal(status(d([h('Dark Roast Coffee', false), h('Dark Roast Coffee', false)]), 'h1'), 'warn');
  assert.equal(status(d([h('Dark Roast Coffee', true), h('Another topic', false)]), 'h1'), 'warn');
  assert.equal(status(d([]), 'kw-h1', 'dark roast coffee'), 'info');
});
test('reviews from another service do not count as missing text', () => {
  assert.equal(status({ ...base(), wordCount: 2400, ownWords: 500, raw: { ...base().raw, words: 416, robots: [] } }, 'js'), 'pass');
  assert.equal(status({ ...base(), wordCount: 2400, ownWords: 2300, raw: { ...base().raw, words: 416, robots: [] } }, 'js'), 'warn');
});
test('the main part of a business name counts as on the page', () => {
  const name = (x) => C.runChecks({ ...base(), local: local({ name: { schema: 'Example Contractor - Kitchens in Austin', page: false, ...x } }) }, '').local.rows[0];
  assert.equal(name({}).where, 'schema'); assert.equal(name({ main: 'Example Contractor' }).where, 'both'); assert.equal(name({ main: 'Example Contractor' }).as, 'Example Contractor');
});
test('image sizes that could not be checked give a note, not a pass', () => {
  const big = (images) => C.runChecks({ ...base(), images }, '').checks.find((c) => c.id === 'big');
  const wait = { src: 'a.jpg', alt: 'x', waiting: true }, ok = { src: 'b.jpg', alt: 'x' }, large = { src: 'c.jpg', alt: 'x', big: true };
  assert.equal(big([ok]).status, 'pass'); assert.equal(big([ok, wait]).status, 'info'); assert.equal(big([large, wait]).status, 'warn');
  assert.equal(big([large]).found, '1 image at least 3 times wider than shown.');
  assert.match(C.allPassed([big([ok, wait])]), /^No problems were found, but 1 image had not loaded/); assert.match(C.allPassed([big([ok])]), /passed all/);
});
test('tags from the previous page are notes, not problems', () => {
  const old = { ...base(), moved: true, canonicals: ['https://example.com/'], description: 'short', schema: { types: [], errors: ['x'] }, social: {} }, r = C.runChecks(old, 'kitchen remodeling');
  for (const id of ['canonical', 'desc', 'schema', 'social', 'kw-desc']) assert.equal(r.checks.find((c) => c.id === id).status, 'info', id);
  assert.equal(r.stale, true); assert.equal(r.index.other, false); assert.equal(C.runChecks(old, '').top.length, 0); assert.match(C.allPassed(r.checks), /some tags were not checked/);
  assert.equal(C.runChecks({ ...old, robots: ['noindex'] }, '').index.ok, true); assert.equal(C.runChecks({ ...old, robots: ['noindex'], raw: { words: 600, robots: ['noindex'] } }, '').index.ok, false);
  // Some sites update all tags. Then the canonical matches, and everything is checked as usual.
  assert.equal(C.runChecks({ ...base(), moved: true }, '').stale, false); assert.equal(status({ ...base(), moved: true, description: '' }, 'desc'), 'fail');
  assert.equal(C.runChecks({ ...old, moved: false }, '').index.other, true);
});
test('a news site or an address with only a postcode is not a local business', () => {
  const org = (x) => C.runChecks({ ...base(), local: local({ business: false, organization: true, ...x }) }, '').local.isLocal;
  const addr = (schema) => ({ ...local().address, schema, found: '', match: false });
  assert.equal(org({}), true); assert.equal(org({ news: true }), false); assert.equal(org({ address: addr('1215') }), false); assert.equal(org({ address: addr('ঢাকা 1215') }), true);
});
test('a Bangla phrase typed in two ways counts once, and WebSite needs a name only on the home page', () => {
  const a = '\u0987\u09b8\u09b0\u09be\u09df\u09c7\u09b2\u09c7\u09b0 \u0996\u09ac\u09b0', b = a.replace('\u09df', '\u09af\u09bc'), r = C.topPhrases([a, a, b].join('\n'), 2);
  assert.equal(r.length, 1); assert.equal(r[0].count, 3);
  const site = [{ types: ['WebSite'], name: '', props: ['url'], json: '{}' }];
  assert.equal(C.schemaReport(site, 'https://example.com/')[0].missing.length, 1); assert.equal(C.schemaReport(site, 'https://example.com/blog/post/')[0].missing.length, 0);
});
test('time labels are not phrases, and a schema name with wrong capitals gets a note', () => {
  const t = ['Kitchen remodeling cost 2 hours ago', 'Kitchen remodeling cost 3 days ago', 'পদ্মা সেতু ২ ঘণ্টা আগে', 'পদ্মা সেতু ৫ মিনিট আগে', 'পদ্মা সেতু ১০ ঘণ্টা আগে'].join('\n');
  const p = C.topPhrases(t, 2).map((x) => x.phrase);
  assert.ok(p.includes('kitchen remodeling') && p.includes('পদ্মা সেতু')); assert.ok(!p.some((x) => /ago|আগে|ঘণ্টা/.test(x)), p.join());
  const note = (type) => C.schemaReport([{ types: [type], name: 'a', props: ['name', 'url'], json: '{}' }])[0].note;
  assert.equal(note('Website'), 'Check the spelling: the correct name is WebSite.'); assert.equal(note('WebSite'), ''); assert.equal(note('Thing'), '');
});
test('a canonical with http or www is the same page, and the advice has the exact address', () => {
  const r = (canonical) => C.runChecks({ ...base(), canonicals: [canonical] }, ''), c = (x) => x.checks.find((y) => y.id === 'canonical');
  const http = r('http://example.com/kitchen-remodeling/');
  assert.equal(c(http).status, 'warn'); assert.match(c(http).found, /^The canonical uses http, but this page uses https/); assert.match(c(http).fix, /https:\/\/example\.com\/kitchen-remodeling\/\. /); assert.equal(http.index.other, false);
  assert.match(c(r('https://www.example.com/kitchen-remodeling/')).found, /with "www"/);
  const other = r('https://example.com/bath/'); assert.equal(c(other).status, 'fail'); assert.match(c(other).fix, /kitchen-remodeling\/\. If/); assert.equal(other.index.other, true);
});
test('shop buttons are not phrases', () => {
  const t = ['Oak night cream Add to cart', 'Oak night cream Add to wishlist Original price was 5', 'Oak night cream Rated 4.00 out of 5 Save 5%'].join('\n'), p = C.topPhrases(t, 2).map((x) => x.phrase);
  assert.deepEqual(p.sort(), ['night cream', 'oak night']);
});
test('short forms such as you\u2019ve do not start or end a phrase', () => {
  const p = C.topPhrases(['Once you\u2019ve hired a contractor', 'Once you\'ve hired a contractor', 'They\u2019re hired contractor'].join('\n'), 2).map((x) => x.phrase);
  assert.ok(!p.some((x) => /once|youve|theyre/.test(x)), p.join());
});
