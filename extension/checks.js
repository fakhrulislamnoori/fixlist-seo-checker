// The rules. Plain functions with no browser access, so they can be tested on their own.
(function (root) {
  const LIMITS = { title: [30, 60], titleWidth: 600, description: [120, 155], wordsFail: 300, wordsWarn: 500 };
  const WEIGHT = { critical: 10, high: 6, medium: 3, low: 1 };
  const VALUE = { pass: 1, warn: 0.5, fail: 0 };
  const CJK = /[\u0e00-\u0eff\u1000-\u109f\u1780-\u17ff\u3040-\u30ff\u3400-\u9fff]/;
  const WEAK = new Set(['click here', 'here', 'read more', 'learn more', 'more', 'this', 'link', 'this link', 'this page', 'more info', 'details', 'see more', 'view more', 'continue reading', 'go']);
  const n = (count, one, many) => count + ' ' + (count === 1 ? one : many || one + 's');

  function norm(s) {
    return (s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').normalize('NFKC').toLowerCase()
      .replace(/[\u2018\u2019'`]/g, '').replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ').trim();
  }
  function countKeyword(text, keyword) {
    const k = norm(keyword);
    if (!k) return 0;
    if (CJK.test(k)) return norm(text).replace(/ /g, '').split(k.replace(/ /g, '')).length - 1;
    const hay = (' ' + norm(text) + ' ').replace(/ /g, '  ');
    return hay.split(' ' + k.replace(/ /g, '  ') + ' ').length - 1;
  }
  const STOP = new Set(('a an the and or but nor so if of to in on at by for from with without into onto over under about as is are was were be been being am do does did has have had can could will would shall should may might must not no yes this that these those there here it its he she they them their his her we us our ours you your yours i my me who whom which what when where why how than then too very also just more most all any each every both some such only own same other out up down off again ' +
    'im ive youre youll dont cant wont thats lets get').split(' '));
  // The most used phrases of a set number of words. A phrase cannot start or end with a filler word.
  function topPhrases(text, size, max = 10) {
    if (CJK.test(text)) return [];
    const map = new Map();
    text.split(/[\n.!?;:,()[\]{}|/•·"“”–—]+|\s-\s/).forEach((part) => {
      const w = part.toLowerCase().replace(/[‘’']/g, '').split(/\s+/).map((x) => x.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{M}\p{N}]+$/gu, '')).filter(Boolean);
      for (let i = 0; i + size <= w.length; i++) {
        const p = w.slice(i, i + size);
        if (STOP.has(p[0]) || STOP.has(p[size - 1]) || p.every((x) => !/\p{L}/u.test(x))) continue;
        const k = p.join(' ');
        map.set(k, (map.get(k) || 0) + 1);
      }
    });
    return [...map].filter(([, c]) => c > 1).sort((a, b) => b[1] - a[1]).slice(0, max).map(([phrase, count]) => ({ phrase, count }));
  }
  // Page text can start with = or +, which a spreadsheet would run as a formula. The quote mark stops that.
  function toCsv(rows) {
    const cell = (v) => { let s = String(v ?? ''); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return '"' + s.replace(/"/g, '""') + '"'; };
    return '\ufeff' + rows.map((r) => r.map(cell).join(',')).join('\r\n');
  }
  const SHORT = Object.fromEntries(('nyc:new york city,ny:new york,nj:new jersey,la:los angeles,sf:san francisco,dc:washington,uk:united kingdom,usa:united states,uae:united arab emirates,' +
    'al:alabama,ak:alaska,az:arizona,ar:arkansas,ca:california,co:colorado,ct:connecticut,de:delaware,fl:florida,ga:georgia,id:idaho,il:illinois,ia:iowa,ks:kansas,ky:kentucky,md:maryland,ma:massachusetts,mi:michigan,mn:minnesota,ms:mississippi,mo:missouri,mt:montana,ne:nebraska,nv:nevada,nh:new hampshire,nm:new mexico,nc:north carolina,nd:north dakota,oh:ohio,pa:pennsylvania,ri:rhode island,sc:south carolina,sd:south dakota,tn:tennessee,tx:texas,ut:utah,vt:vermont,va:virginia,wa:washington,wv:west virginia,wi:wisconsin,wy:wyoming').split(',').map((x) => x.split(':')));
  function matchKeyword(text, keyword) {
    if (countKeyword(text, keyword)) return 'exact';
    // Not the exact phrase: look for the important words, and accept short forms such as NYC for New York City.
    const have = new Set(norm(text).split(' ')), all = norm(keyword).split(' ').filter(Boolean);
    [...have].forEach((w) => { if (SHORT[w]) SHORT[w].split(' ').forEach((x) => have.add(x)); });
    const need = all.filter((w) => !STOP.has(w));
    const found = (w) => have.has(w) || (!!SHORT[w] && SHORT[w].split(' ').every((x) => have.has(x)));
    return all.length > 1 && (need.length ? need : all).every(found) ? 'partial' : 'none';
  }

  // robots.txt, following Google's rules: most specific agent, then longest path, and Allow wins a tie.
  function robotsAllows(body, url) {
    const groups = [];
    let cur = null, inRules = true;
    (body || '').split(/\r\n|\r|\n/).forEach((line) => {
      const m = line.replace(/#.*/, '').match(/^\s*([a-z-]+)\s*:\s*(.*?)\s*$/i);
      if (!m) return;
      const key = m[1].toLowerCase();
      if (key === 'user-agent') {
        if (inRules) { cur = { agents: [], rules: [] }; groups.push(cur); inRules = false; }
        cur.agents.push(m[2].toLowerCase());
      } else if ((key === 'allow' || key === 'disallow') && cur) {
        inRules = true;
        if (m[2]) cur.rules.push({ allow: key === 'allow', path: m[2] });
      }
    });
    const pick = (a) => groups.filter((g) => g.agents.includes(a));
    const mine = pick('googlebot').length ? pick('googlebot') : pick('*');
    const u = new URL(url);
    const path = u.pathname + u.search;
    let best = null;
    mine.flatMap((g) => g.rules).forEach((r) => {
      const end = r.path.endsWith('$');
      const src = (end ? r.path.slice(0, -1) : r.path).split('*').map((s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('.*');
      if (!new RegExp('^' + src + (end ? '$' : '')).test(path)) return;
      if (!best || r.path.length > best.path.length || (r.path.length === best.path.length && r.allow)) best = r;
    });
    return { allowed: !best || best.allow, rule: best && !best.allow ? 'Disallow: ' + best.path : '' };
  }
  const hasNoindex = (list) => (list || []).some((c) => /(^|[\s,])(noindex|none)([\s,]|$)/i.test(c));
  function headerNoindex(value) {
    let agent = '';
    return (value || '').split(',').some((part) => {
      let t = part.trim().toLowerCase();
      const m = t.match(/^([a-z0-9_-]+)\s*:\s*(.*)$/);
      if (m && !/^(unavailable_after|max-)/.test(m[1])) { agent = m[1]; t = m[2].trim(); }
      return (t === 'noindex' || t === 'none') && (!agent || agent === 'googlebot');
    });
  }
  function tidyUrl(u) {
    try {
      const x = new URL(u);
      x.hash = '';
      [...x.searchParams.keys()].forEach((k) => { if (/^(utm_|gclid|fbclid|msclkid|srsltid)/i.test(k)) x.searchParams.delete(k); });
      return { base: x.origin + (x.pathname.replace(/\/+$/, '') || '/'), query: x.search };
    } catch { return { base: u, query: '' }; }
  }

  // Opens a Google search for this address, so the user can see if the page is indexed.
  function googleCheckUrl(u) {
    const x = new URL(u);
    return 'https://www.google.com/search?q=' + encodeURIComponent('site:' + x.host + x.pathname + tidyUrl(u).query);
  }

  function indexing(d) {
    if (d.status >= 400) return { ok: false, reason: 'The page returns error code ' + d.status + '.', fix: 'Make the page load normally (code 200), or redirect it to a page that works.' };
    if (hasNoindex(d.robots)) return { ok: false, reason: 'A robots tag on the page says "noindex".', fix: 'If this page should appear in Google, remove "noindex" from the robots meta tag. In WordPress, check your SEO plugin and Settings > Reading.' };
    if (d.raw && hasNoindex(d.raw.robots)) return { ok: false, reason: 'The original HTML has a "noindex" tag that JavaScript removes later.', fix: 'Remove "noindex" from the original HTML. Google may stop before it runs the JavaScript.' };
    if (headerNoindex(d.xRobots)) return { ok: false, reason: 'The server sends an X-Robots-Tag header with "noindex".', fix: 'Ask your developer or host to remove the X-Robots-Tag "noindex" header for this page.' };
    if (d.robotsTxt && d.robotsTxt.body) {
      const r = robotsAllows(d.robotsTxt.body, d.url);
      if (!r.allowed) return { ok: false, reason: 'robots.txt blocks Google from this page (' + r.rule + ').', fix: 'Edit robots.txt and remove or change the rule "' + r.rule + '" if this page should appear in Google.' };
    }
    return { ok: true, reason: 'No noindex tag or robots.txt block was found.' };
  }

  function linkIssue(l) {
    if (l.widget || l.kind === 'button') return '';
    if (l.kind === 'empty') return 'No address';
    if (!l.text && l.kind !== 'other') return 'No text';
    return ['internal', 'external'].includes(l.kind) && WEAK.has(norm(l.text)) ? 'Weak text' : '';
  }
  // A short address for reports: no protocol, no tracking parts. The link itself keeps the full address.
  const TRACK = /^(utm_\w+|gclid|gbraid|wbraid|fbclid|msclkid|yclid|mc_[ce]id|_ga|_gl|srsltid|biw|bih|sxsrf|sca_\w+|ei|ved|uact|oq|aqs|gs_\w+|sclient|sourceid|ie|rlz|stick|dpr)$/i;
  function shortUrl(u, max = 85) {
    let s = u;
    try {
      const x = new URL(u);
      if (/^https?:$/.test(x.protocol)) {
        const q = x.search.slice(1).split('&').filter((p) => p && !TRACK.test(p.split('=')[0])).join('&');
        s = x.host.replace(/^www\./, '') + x.pathname + (q ? '?' + q : '') + x.hash;
        try { s = decodeURI(s); } catch { /* keep encoded */ }
      }
    } catch { /* not a full address */ }
    return s.length > max ? s.slice(0, max - 1) + '…' : s;
  }

  function runChecks(d, keyword) {
    const out = [];
    const add = (id, area, name, level, status, found, fix) => out.push({ id, area, name, level, weight: WEIGHT[level], status, found, fix: fix || '' });

    // Critical and high
    const idx = indexing(d);
    add('index', 'Technical', 'Google indexing', 'critical', idx.ok ? 'pass' : 'fail', idx.reason, idx.fix);

    const tl = [...d.title].length, [tMin, tMax] = LIMITS.title;
    if (!tl) add('title', 'Snippet', 'Page title', 'critical', 'fail', 'The page has no title.', 'Add one clear title of ' + tMin + '–' + tMax + ' characters that names the main topic.');
    else if (d.titleCount > 1) add('title', 'Snippet', 'Page title', 'critical', 'warn', 'The page has ' + d.titleCount + ' title tags.', 'Keep one title tag. Two SEO plugins, or a plugin plus the theme, often cause this.');
    else if (tl < tMin) add('title', 'Snippet', 'Page title', 'high', 'warn', 'The title is short: ' + n(tl, 'character') + '.', 'Write ' + tMin + '–' + tMax + ' characters. Add what the page offers, the place, or your brand.');
    // Google cuts titles by width, not by a number of characters.
    else if ((d.titleWidth || tl * 9.5) > LIMITS.titleWidth) add('title', 'Snippet', 'Page title', 'medium', 'warn', 'The title is too wide for Google: ' + tl + ' characters.', 'Google may cut the end. Shorten it to about ' + tMax + ' characters, with the main topic near the start.');
    else if (tl > tMax) add('title', 'Snippet', 'Page title', 'critical', 'pass', tl + ' characters. It is a little long, but it should fit in Google.');
    else add('title', 'Snippet', 'Page title', 'critical', 'pass', 'Good length: ' + tl + ' characters.');

    const h1s = d.headings.filter((h) => h.level === 1), h1Text = h1s.filter((h) => h.text);
    if (!h1s.length) add('h1', 'Content', 'Main heading (H1)', 'high', 'fail', 'The page has no H1.', 'Add one H1 at the top that says what the page is about.');
    else if (!h1Text.length) add('h1', 'Content', 'Main heading (H1)', 'high', 'fail', 'The H1 is empty.', 'Put text in the H1, or alt text if it is an image.');
    else if (h1s.length > 1 && h1s.some((h) => h.added)) {
      const extra = h1s.filter((h) => h.added);
      add('h1', 'Content', 'Main heading (H1)', 'high', 'warn', 'The page has ' + h1s.length + ' H1 headings, but ' + extra.length + (extra.length === 1 ? ' is' : ' are') + ' not in the original HTML: "' + extra[0].text.slice(0, 60) + '".', 'Another browser extension or JavaScript may have added it. Turn off other extensions, reload the page and scan again. If it is still there, change it to H2.');
    } else if (h1s.length > 1) add('h1', 'Content', 'Main heading (H1)', 'high', 'warn', 'The page has ' + h1s.length + ' H1 headings.', 'Keep the most important one as H1 and change the others to H2 or H3.');
    else add('h1', 'Content', 'Main heading (H1)', 'high', 'pass', 'One H1: "' + h1Text[0].text.slice(0, 90) + '"');

    const dl = [...d.description].length, [dMin, dMax] = LIMITS.description;
    if (!dl) add('desc', 'Snippet', 'Meta description', 'high', 'fail', 'The page has no meta description.', 'Write ' + dMin + '–' + dMax + ' characters: what the page offers, one benefit, and a call to action.');
    else if (d.descriptionCount > 1) add('desc', 'Snippet', 'Meta description', 'high', 'warn', 'The page has ' + d.descriptionCount + ' meta descriptions.', 'Keep one. Two SEO plugins, or a plugin plus the theme, often cause this.');
    else if (dl < dMin) add('desc', 'Snippet', 'Meta description', 'high', 'warn', 'The description is short: ' + n(dl, 'character') + '.', 'Extend it to ' + dMin + '–' + dMax + ' characters with a benefit and a call to action.');
    else if (dl > dMax) add('desc', 'Snippet', 'Meta description', 'high', 'warn', 'The description is long: ' + dl + ' characters.', 'Shorten it to ' + dMax + ' characters or fewer so Google is less likely to cut it.');
    else add('desc', 'Snippet', 'Meta description', 'high', 'pass', 'Good length: ' + dl + ' characters.');

    const canon = [...new Set(d.canonicals)], me = tidyUrl(d.url);
    if (!canon.length) add('canonical', 'Technical', 'Canonical', 'high', 'warn', 'No canonical tag was found.', 'Add a canonical tag with this page\'s own address. Most SEO plugins do this for you.');
    else if (canon.length > 1) add('canonical', 'Technical', 'Canonical', 'high', 'fail', 'There are ' + canon.length + ' different canonical tags.', 'Keep one canonical tag. Google may ignore all of them when they disagree.');
    else {
      const c = tidyUrl(canon[0]);
      if (c.base !== me.base) add('canonical', 'Technical', 'Canonical', 'high', 'fail', 'The canonical points to another page: ' + canon[0], 'If this page should rank, change the canonical to ' + me.base + me.query + '. If the other page is the main version, leave it.');
      else if (c.query !== me.query) add('canonical', 'Technical', 'Canonical', 'high', 'warn', 'The canonical has different URL parameters: ' + canon[0], 'This is fine for filter, search or tracking addresses. If this exact page should rank, point the canonical to it.');
      else add('canonical', 'Technical', 'Canonical', 'high', 'pass', 'It points to this page.');
    }

    idx.other = canon.length === 1 && tidyUrl(canon[0]).base !== me.base;

    const wc = d.wordCount;
    add('words', 'Content', 'Word count', 'medium', wc < LIMITS.wordsFail ? 'fail' : wc < LIMITS.wordsWarn ? 'warn' : 'pass', n(wc, 'word') + ' in the main content.',
      'Check that the page is not too thin. Add useful detail, such as answers, examples, steps or prices. This is a hint, not a Google ranking factor.');

    // Medium
    const internal = d.links.filter((l) => l.kind === 'internal'), inContent = internal.filter((l) => l.content).length;
    add('internal', 'Links', 'Internal links', 'medium', inContent ? 'pass' : 'fail', inContent ? n(internal.length, 'internal link') + ' on the page, ' + inContent + ' in the main content.' : internal.length ? n(internal.length, 'internal link') + ' on the page, but none in the main content.' : 'The page has no internal links.', 'Link to 2–3 related pages on your site from the text, using words that describe each page.');

    const needAlt = d.images.filter((i) => !i.decorative), noAlt = needAlt.filter((i) => i.alt === null);
    if (!d.images.length) add('alt', 'Images', 'Image alt text', 'medium', 'info', 'No images were found.');
    else add('alt', 'Images', 'Image alt text', 'medium', !noAlt.length ? 'pass' : noAlt.length > needAlt.length / 2 ? 'fail' : 'warn', noAlt.length ? noAlt.length + ' of ' + n(d.images.length, 'image') + ' have no alt text.' : (d.images.length === 1 ? 'The image has' : 'All ' + d.images.length + ' images have') + ' an alt attribute.', 'Describe each image in a few words. Use alt="" only for decoration. The Images tab lists them.');

    const secure = /^https:/i.test(d.url);
    add('https', 'Technical', 'HTTPS', 'medium', secure ? 'pass' : 'fail', secure ? 'The page uses a secure connection.' : 'The page is not secure (HTTP).', 'Turn on an SSL certificate with your host and redirect HTTP to HTTPS.');
    const mobile = /width\s*=/i.test(d.viewport);
    add('viewport', 'Technical', 'Mobile viewport', 'medium', mobile ? 'pass' : 'fail', mobile ? 'The mobile viewport tag is set.' : 'The mobile viewport tag is missing.', 'Add <meta name="viewport" content="width=device-width, initial-scale=1"> to the head.');

    if (!d.raw) add('js', 'Technical', 'Content without JavaScript', 'medium', 'info', 'FixList could not read the original HTML of this page.');
    else {
      const late = wc >= 100 && d.raw.words < wc * 0.5;
      add('js', 'Technical', 'Content without JavaScript', 'medium', late ? 'warn' : 'pass', late ? 'Only about ' + d.raw.words + ' of ' + wc + ' words are in the original HTML.' : 'The main text is in the original HTML.', 'Ask your developer for server-side rendering, so search engines see the text without running JavaScript.');
    }
    const broken = d.images.filter((i) => i.broken).length;
    if (d.images.length) add('broken', 'Images', 'Broken images', 'medium', broken ? 'fail' : 'pass', broken ? n(broken, 'image') + ' did not load.' : 'No broken images were found.', 'Replace the file or correct the image address. An ad blocker can also cause this. The Images tab lists them.');

    // Low
    let prev = 0;
    const jumps = [];
    d.headings.forEach((h) => { if (prev && h.level > prev + 1) jumps.push('H' + prev + ' to H' + h.level); prev = h.level; });
    if (d.headings.length) add('order', 'Content', 'Heading order', 'low', jumps.length ? 'warn' : 'pass', jumps.length ? 'Levels are skipped ' + n(jumps.length, 'time') + ' (' + [...new Set(jumps)].slice(0, 3).join(', ') + ').' : 'No heading levels are skipped.', 'Go down one level at a time: H2, then H3, then H4. This mainly helps people who use screen readers.');

    const issues = d.links.map(linkIssue), many = (x) => issues.filter((y) => y === x).length;
    const weak = many('Weak text'), noText = many('No text'), noAddress = many('No address'), linkCount = weak + noText + noAddress;
    const parts = [noText && n(noText, 'link') + ' without text', noAddress && n(noAddress, 'link') + ' without an address', weak && n(weak, 'link') + ' with weak text such as "read more"'].filter(Boolean);
    const linkFix = [noAddress && 'Give each link a real address.', noText && 'Add text or an aria-label, so people and Google know where the link goes.', weak && 'Use words that describe the page the link opens.'].filter(Boolean).join(' ');
    if (d.links.length) add('anchors', 'Links', 'Link text', linkCount >= 10 ? 'medium' : 'low', linkCount ? 'warn' : 'pass',
      linkCount ? parts.join(', ') + '.' : 'Links have a target and clear text.', linkFix);

    const ext = d.links.filter((l) => l.kind === 'external').length;
    add('external', 'Links', 'External links', 'low', ext ? 'pass' : 'warn', ext ? n(ext, 'external link') + ' on the page.' : 'The page has no external links.', 'Link to one trusted source, such as an official website, where it helps the reader.');

    const s = d.schema;
    if (s.errors.length) add('schema', 'Technical', 'Schema', 'low', 'fail', n(s.errors.length, 'schema block') + ' has a code error.', 'Correct the code and test it with the Rich Results Test. Search engines skip schema they cannot read.');
    else if (s.types.length) add('schema', 'Technical', 'Schema', 'low', 'pass', 'Found: ' + s.types.slice(0, 30).join(', ') + (s.types.length > 30 ? ' and ' + (s.types.length - 30) + ' more' : '') + '.');
    else add('schema', 'Technical', 'Schema', 'low', 'info', 'No schema was found. It is optional, but it can help you get rich results.');

    const miss = ['title', 'description', 'image'].filter((k) => !d.social['og:' + k]);
    add('social', 'Technical', 'Social sharing tags', 'low', miss.length ? 'warn' : 'pass', miss.length ? 'Missing Open Graph: ' + miss.join(', ') + '.' : 'Title, description and image are set.', 'Add the missing Open Graph tags so shared links look good. Most SEO plugins have a Social tab.');

    const big = d.images.filter((i) => i.big).length;
    const waiting = d.images.filter((i) => i.waiting).length;
    if (d.images.length) add('big', 'Images', 'Oversized images', 'low', big ? 'warn' : 'pass', (big ? n(big, 'image') + ' at least 3 times wider than shown.' : 'No image is 3 times wider than shown.') + (waiting ? ' ' + n(waiting, 'image') + ' had not loaded, so the size was not checked.' : ''), 'Resize the images to about the size they appear, then compress them or use WebP.');

    add('sitemap', 'Technical', 'Sitemap', 'low', d.sitemaps.length ? 'pass' : 'warn', d.sitemaps.length ? 'A sitemap was found.' : 'No sitemap was found in robots.txt or at the usual address.', 'Create an XML sitemap, add it to robots.txt and submit it in Google Search Console.');
    add('lang', 'Technical', 'Page language', 'low', d.lang ? 'pass' : 'warn', d.lang ? 'Language is set to "' + d.lang + '".' : 'The page language is not set.', 'Add the language to the html tag, for example <html lang="en">.');

    if (d.hreflang.length) {
      const bad = [];
      if (d.hreflang.some((x) => !/^(x-default|[a-z]{2,3}(-[a-z]{4})?(-([a-z]{2}|\d{3}))?)$/i.test(x.lang))) bad.push('a language code is not valid');
      if (!d.hreflang.some((x) => { const t = tidyUrl(x.href); return t.base === me.base && t.query === me.query; })) bad.push('this page is not in its own list');
      const codes = d.hreflang.map((x) => x.lang.toLowerCase());
      if (new Set(codes).size !== codes.length) bad.push('a language is listed twice');
      add('hreflang', 'Technical', 'Hreflang', 'low', bad.length ? 'fail' : 'pass', bad.length ? 'Problem: ' + bad.join('; ') + '.' : n(codes.length, 'language version') + ' listed correctly.', 'List every language version once with a valid code, and include this page itself.');
    }

    // Keyword
    const kw = (keyword || '').trim();
    if (norm(kw)) {
      const place = (id, name, level, text, fix) => {
        const m = matchKeyword(text, kw);
        add('kw-' + id, 'Keyword', 'Keyword in ' + name, level, m === 'exact' ? 'pass' : m === 'partial' ? 'warn' : 'fail',
          m === 'exact' ? 'The exact keyword is there.' : m === 'partial' ? 'The main words are there, but not as the exact phrase.' : 'The keyword is not there.', fix);
      };
      place('title', 'title', 'high', d.title, 'Put "' + kw + '" in the title, near the start, in a natural way.');
      place('h1', 'H1', 'high', h1Text.map((h) => h.text).join(' | '), 'Use "' + kw + '" in the H1 in a natural way.');
      place('desc', 'description', 'medium', d.description, 'Mention "' + kw + '" once in the meta description.');
      place('intro', 'first 50 words', 'medium', d.intro, 'Mention "' + kw + '" in the opening paragraph.');
      const h2 = d.headings.filter((h) => h.level === 2).map((h) => matchKeyword(h.text, kw));
      const h2Status = h2.includes('exact') ? 'pass' : h2.includes('partial') ? 'warn' : 'fail';
      add('kw-h2', 'Keyword', 'Keyword in an H2', 'medium', h2Status, h2Status === 'pass' ? 'At least one H2 has the exact keyword.' : h2Status === 'warn' ? 'An H2 has the main words, but not as the exact phrase.' : 'No H2 has the keyword.', 'Use "' + kw + '" in one H2 where it reads naturally.');
      let path = new URL(d.url).pathname;
      try { path = decodeURIComponent(path); } catch { /* keep the encoded path */ }
      if (path === '/') add('kw-url', 'Keyword', 'Keyword in URL', 'low', 'info', 'This is the homepage, so the URL has no keyword.');
      else {
        const inUrl = matchKeyword(path, kw) !== 'none';
        add('kw-url', 'Keyword', 'Keyword in URL', 'low', inUrl ? 'pass' : 'info', inUrl ? 'The keyword is in the page address.' : 'The keyword is not in the page address. Do not change a live address only for this.');
      }
      const altHit = d.images.some((i) => countKeyword(i.alt || '', kw));
      if (d.images.length) add('kw-alt', 'Keyword', 'Keyword in alt text', 'low', 'info', altHit ? 'At least one image alt text has the keyword.' : 'No image alt text has the keyword. Use it only if it describes the image.');
      const count = countKeyword(d.text, kw), size = norm(kw).split(' ').length, share = wc ? count * size / wc * 100 : 0;
      const heavy = count >= 8 && share > 4;
      add('kw-count', 'Keyword', 'Keyword use', 'medium', !count || heavy ? 'warn' : 'pass', 'Used ' + n(count, 'time') + ' in the main content' + (heavy ? ', which looks like too much.' : '.'), heavy ? 'Replace some of them with other words that mean the same.' : 'Use "' + kw + '" a few times where it fits naturally.');
    }

    const scored = out.filter((c) => c.status in VALUE);
    let score = Math.round(scored.reduce((a, c) => a + c.weight * VALUE[c.status], 0) / scored.reduce((a, c) => a + c.weight, 0) * 100);
    if (!idx.ok) score = Math.min(score, 30);
    const lost = (c) => c.weight * (1 - VALUE[c.status]);
    const top = scored.filter((c) => c.status !== 'pass').sort((a, b) => lost(b) - lost(a) || b.weight - a.weight).slice(0, 5);
    // Without a real problem or a high priority warning, there is nothing to fix first.
    const serious = (c) => c.level === 'critical' || c.level === 'high' || (c.level === 'medium' && c.status === 'fail');
    const topTitle = !top.length ? 'Nothing to fix' : top.some(serious) ? 'Fix these first' : 'Small improvements';
    return { score, checks: out, top, topTitle, index: idx };
  }

  const api = { LIMITS, WEAK, norm, countKeyword, topPhrases, toCsv, matchKeyword, robotsAllows, headerNoindex, googleCheckUrl, linkIssue, shortUrl, runChecks };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.FixListChecks = api;
})(typeof self !== 'undefined' ? self : this);
