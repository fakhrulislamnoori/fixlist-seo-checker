// Runs inside the page being checked. It only reads; it never changes the page.
(async () => {
  // Sliders copy their slides so they can loop. The copies are not real content.
  const COPY = '[class*=owl-item].cloned,.swiper-slide-duplicate,.slick-cloned,.splide__slide--clone,.glide__slide--clone,.tns-slide-cloned,.bx-clone';
  // The WordPress admin bar is only visible to logged-in users, so it is never part of the check.
  const real = (e) => !e.closest('#wpadminbar,' + COPY);
  // Review widgets add links that the website owner cannot edit.
  const WIDGET = '.ti-widget,.trustpilot-widget,.jdgm-widget,.yotpo,.rplg,.sk-ww-google-reviews,[class*=elfsight-app]';
  const SKIP = COPY + ',#wpadminbar,script,style,noscript,template,svg,iframe,object,nav,footer,aside,select,textarea,[role=navigation],[role=contentinfo],[aria-hidden=true],#onetrust-consent-sdk,#CybotCookiebotDialog,#cookie-law-info-bar,.cookie-banner,.cookie-notice,[role=tooltip],' +
    // Trustindex adds dates, tooltips and buttons to its reviews only after they scroll into view.
    '.ti-with-tooltip,.ti-verified-tooltip,.ti-read-more';
  // For the whole-page count, only code, slider copies and the admin bar are left out.
  const CODE = COPY + ',#wpadminbar,script,style,noscript,template,svg,iframe,object';
  const BLOCK = 'p,div,li,h1,h2,h3,h4,h5,h6,td,th,dt,dd,section,article,main,header,blockquote,figcaption,button,label,pre,address,summary,body';
  const clean = (s) => (s || '').replace(/\s+/g, ' ').trim();
  const UNSPACED = /[\u0e00-\u0eff\u1000-\u109f\u1780-\u17ff\u3040-\u30ff\u3400-\u9fff]/g;

  function wordsOf(text) {
    if ((text.match(UNSPACED) || []).length > text.length * 0.2 && Intl.Segmenter) {
      return [...new Intl.Segmenter(undefined, { granularity: 'word' }).segment(text)].filter((s) => s.isWordLike).map((s) => s.segment);
    }
    return text.split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w));
  }
  // Text with one line per block, so phrases never run from one block into the next.
  function linesOf(root, skip = SKIP) {
    if (!root) return '';
    let out = '', last = null;
    const doc = root.ownerDocument;
    const walker = doc.createTreeWalker(root, 5, { acceptNode(n) {
      if (n.nodeType === 3) return 1;
      if (n.matches(skip)) return 2;
      if (skip === SKIP && n.localName === 'header' && !n.closest('main,article')) return n.querySelector('h1') ? 3 : 2;
      return n.localName === 'br' ? 1 : 3;
    } });
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      if (n.nodeType === 1) { out += '\n'; continue; }
      const block = n.parentElement && n.parentElement.closest(skip === CODE ? BLOCK + ',a,option' : BLOCK);
      if (block !== last) { out += '\n'; last = block; }
      out += n.data.replace(/\s+/g, ' ');
    }
    return out;
  }
  const textOf = (root) => clean(linesOf(root));
  function rootOf(doc) {
    const mains = doc.querySelectorAll('main,[role=main]');
    const articles = doc.querySelectorAll('article');
    // Some pages have one <main> inside another by mistake. Then the outer one is the real one.
    const outer = [...mains].filter((m) => !m.parentElement.closest('main,[role=main]'));
    const pick = outer.length === 1 ? outer[0] : (!mains.length && articles.length === 1 ? articles[0] : null);
    return pick && wordsOf(textOf(pick)).length >= 50 ? pick : doc.body;
  }
  function metas(doc, name) {
    return [...doc.querySelectorAll('meta[name],meta[property]')]
      .filter((m) => (m.getAttribute('name') || m.getAttribute('property') || '').toLowerCase() === name)
      .map((m) => clean(m.getAttribute('content')));
  }
  const robotsOf = (doc) => [...metas(doc, 'robots'), ...metas(doc, 'googlebot')].filter(Boolean);
  const abs = (u) => { try { return new URL(u, document.baseURI).href; } catch { return ''; } };
  async function get(url, opts) {
    const c = new AbortController();
    const t = setTimeout(() => c.abort(), 8000);
    try {
      const r = await fetch(url, { signal: c.signal, credentials: 'same-origin', ...opts });
      const body = opts && opts.method === 'HEAD' ? '' : await r.text();
      return { ok: r.ok, status: r.status, type: r.headers.get('content-type') || '', xRobots: r.headers.get('x-robots-tag') || '', url: r.url, body };
    } catch { return null; } finally { clearTimeout(t); }
  }

  const root = rootOf(document);
  const lines = linesOf(root);
  const text = clean(lines);
  const words = wordsOf(text);

  // First 50 words: start at the first real paragraph after the H1.
  const h1 = document.querySelector('h1');
  const para = [...(root || document).querySelectorAll('p')].find((p) =>
    (!h1 || (h1.compareDocumentPosition(p) & 4)) && !p.closest('nav,footer,aside') && wordsOf(clean(p.textContent)).length >= 8);
  let introSource = text;
  if (para) {
    const start = clean(para.textContent);
    const at = text.indexOf(start.slice(0, 60));
    introSource = at >= 0 ? text.slice(at) : start;
  }
  const spaced = !((introSource.match(UNSPACED) || []).length > introSource.length * 0.2);
  const intro = wordsOf(introSource).slice(0, 50).join(spaced ? ' ' : '');

  const headings = [...document.querySelectorAll('h1,h2,h3,h4,h5,h6')].filter(real).map((el) => ({
    level: +el.localName[1],
    text: clean(el.textContent) || clean([...el.querySelectorAll('img[alt]')].map((i) => i.alt).join(' ')),
    hidden: el.checkVisibility ? !el.checkVisibility() : false
  }));

  const bare = (h) => h.replace(/^www\./, '');
  const here = bare(location.hostname);
  // Many sites use links without an address as buttons, such as a menu icon, "Go to top" or a language flag.
  const BUTTON = /menu|toggle|scroll|top\b|close|open|slide|prev|next|tab\b|tabs|accordion|collapse|dropdown|popup|modal|share|print|lang|translat|flag|cart|search|filter|cookie|consent|more-desc|load-more|show-more|nav-link|gallery|lightbox|zoom|enlarge|expand|wishlist|compare|quick-?view|review|stock/i;
  const isButton = (a) => /^\s*javascript:/i.test(a.getAttribute('href')) || a.matches('[role=button],[role=tab],[role=menuitem],[onclick],[aria-expanded],[aria-controls],[aria-haspopup],[data-toggle],[data-bs-toggle]') ||
    BUTTON.test(a.id + ' ' + (a.getAttribute('class') || '')) || !root.contains(a) || !!a.closest('nav,footer,[role=navigation]') || !!(a.closest('header') && !a.closest('main,article'));
  const links = [...document.querySelectorAll('a[href]')].filter((a) => a.namespaceURI === 'http://www.w3.org/1999/xhtml' && real(a)).map((a) => {
    const raw = a.getAttribute('href').trim();
    const href = abs(raw);
    const label = clean(a.textContent) || clean(a.getAttribute('aria-label')) || clean([...a.querySelectorAll('img[alt]')].map((i) => i.alt).join(' ')) ||
      clean([...a.querySelectorAll('svg title')].map((t) => t.textContent).join(' ')) || clean(a.title) ||
      (a.getAttribute('aria-labelledby') ? 'labelled' : '');
    let kind = 'other';
    if (raw === '' || raw === '#' || /^javascript:/i.test(raw)) kind = isButton(a) ? 'button' : 'empty';
    else if (/^https?:/i.test(href)) {
      const host = bare(new URL(href).hostname);
      kind = host === here || host.endsWith('.' + here) || here.endsWith('.' + host) ? 'internal' : 'external';
      if (kind === 'internal' && raw.startsWith('#')) kind = 'jump';
    }
    const rel = (a.getAttribute('rel') || '').toLowerCase();
    // Helps people find a link that has no text or no address.
    const hint = kind === 'empty' || kind === 'button' || !label ? (a.id ? '#' + a.id : [...a.classList].slice(0, 2).map((c) => '.' + c).join('')) || clean(a.title) : '';
    return { href: kind === 'empty' || kind === 'button' ? raw || '(empty)' : href || raw, hint, text: label.slice(0, 160), kind, widget: !!a.closest(WIDGET), nofollow: /\b(nofollow|ugc|sponsored)\b/.test(rel),
      content: !!root && root.contains(a) && !a.closest('nav,footer,aside,[role=navigation]') && !(a.closest('header') && !a.closest('main,article')) };
  });

  const images = [...document.querySelectorAll('img')].filter(real).map((img) => {
    const box = img.getBoundingClientRect();
    let src = img.currentSrc || img.src || '';
    // Some sites show a placeholder first and keep the real address in a data attribute.
    const file = src.startsWith('data:') ? '' : src.split(/[?#]/)[0].split('/').pop();
    const later = [...img.attributes].filter((x) => x.name.startsWith('data-')).map((x) => x.value.trim().split(/[\s,]+/)[0]).find((v) => /\.(jpe?g|png|webp|avif|gif|svg)([?#]|$)/i.test(v));
    const holder = !!later && abs(later) !== src && (!file || /lazy|load|blank|placeholder|spacer|transparent|pixel|1x1/i.test(file));
    if (holder || !src) src = later ? abs(later) : img.getAttribute('data-src') || '';
    const svg = /\.svg(\?|#|$)/i.test(src) || src.startsWith('data:image/svg');
    return { src: src.slice(0, 600), alt: img.getAttribute('alt'),
      decorative: ['presentation', 'none'].includes(img.getAttribute('role')) || !!img.closest('[aria-hidden=true]') || !!img.getAttribute('aria-label'),
      // Lazy images load only when they come near the screen, so their size is unknown until then.
      waiting: box.width > 0 && (holder || (img.loading === 'lazy' && !img.complete)),
      w: holder ? 0 : img.naturalWidth, h: holder ? 0 : img.naturalHeight, shown: Math.round(box.width),
      broken: !holder && !!(img.getAttribute('src') || img.currentSrc) && !svg && img.complete && img.naturalWidth === 0,
      big: !holder && !svg && box.width > 0 && img.naturalWidth >= box.width * 3 && img.naturalWidth - box.width >= 400 };
  }).filter((i) => i.src && !(i.w === 1 && i.h === 1));

  const schema = { types: [], errors: [] };
  const addType = (o) => {
    if (Array.isArray(o)) return o.forEach(addType);
    if (!o || typeof o !== 'object') return;
    if (o['@type']) schema.types.push(...[].concat(o['@type']).map(String));
    Object.entries(o).forEach(([k, v]) => { if (k !== '@type' && v && typeof v === 'object') addType(v); });
  };
  document.querySelectorAll('script[type="application/ld+json" i]').forEach((s) => {
    const code = s.textContent.replace(/^\s*(\/\*\s*)?<!\[CDATA\[(\s*\*\/)?/, '').replace(/(\/\*\s*)?\]\]>(\s*\*\/)?\s*$/, '').replace(/^\s*<!--/, '').replace(/-->\s*$/, '').trim();
    if (!code) return;
    try { addType(JSON.parse(code)); } catch (e) { schema.errors.push(String(e.message).slice(0, 160)); }
  });
  document.querySelectorAll('[itemtype]').forEach((e) => schema.types.push(...e.getAttribute('itemtype').trim().split(/\s+/).map((t) => t.split(/[/#]/).pop())));
  schema.types = [...new Set(schema.types.filter(Boolean))].slice(0, 60);

  const social = {};
  ['og:title', 'og:description', 'og:image', 'og:type', 'og:url', 'twitter:card', 'twitter:title', 'twitter:description', 'twitter:image'].forEach((k) => { social[k] = metas(document, k)[0] || ''; });

  const [page, robots] = await Promise.all([
    get(location.href.split('#')[0], { cache: 'force-cache' }),
    get(location.origin + '/robots.txt')
  ]);
  const robotsOk = robots && robots.ok && !/^\s*</.test(robots.body);
  let sitemaps = robotsOk ? [...robots.body.matchAll(/^\s*sitemap\s*:\s*(\S+)/gim)].map((m) => m[1]) : [];
  if (!sitemaps.length) {
    for (const path of ['/sitemap.xml', '/sitemap_index.xml']) {
      const r = await get(location.origin + path, { method: 'HEAD' });
      if (r && r.ok && /xml/i.test(r.type)) { sitemaps = [location.origin + path]; break; }
    }
  }
  let raw = null;
  if (page && page.ok && /html/i.test(page.type)) {
    const doc = new DOMParser().parseFromString(page.body, 'text/html');
    raw = { words: wordsOf(textOf(rootOf(doc))).length, robots: robotsOf(doc), title: clean(doc.title), h1: doc.querySelectorAll('h1').length };
    // Mark H1s that are not in the original HTML. JavaScript or another extension added them.
    const key = (s) => s.replace(/\s+/g, '').toLowerCase();
    const original = [...doc.querySelectorAll('h1')].map((e) => key(e.textContent));
    const h1s = headings.filter((x) => x.level === 1);
    if (h1s.length > original.length) h1s.forEach((x) => { x.added = !original.includes(key(x.text)); });
  }
  const nav = performance.getEntriesByType('navigation')[0];
  // Some sites change pages without loading them again. Then tags from the previous page can stay behind.
  const place = (u) => { try { return new URL(u).pathname.replace(/\/+$/, ''); } catch { return ''; } };
  const moved = !!nav && /^https?:/.test(nav.name) && place(nav.name) !== place(location.href);
  const titles = [...document.querySelectorAll('title')].filter((t) => t.namespaceURI === 'http://www.w3.org/1999/xhtml');

  return {
    url: location.href, moved, status: (nav && nav.responseStatus) || 0, html: /html/i.test(document.contentType),
    title: clean(document.title), titleCount: titles.length,
    description: metas(document, 'description')[0] || '', descriptionCount: metas(document, 'description').length,
    canonicals: [...document.querySelectorAll('link[rel~="canonical" i]')].map((l) => abs(l.getAttribute('href') || '')).filter(Boolean),
    robots: robotsOf(document), xRobots: page ? page.xRobots : '',
    robotsTxt: robots ? { status: robots.status, body: robotsOk ? robots.body.slice(0, 500000) : '' } : null,
    sitemaps: sitemaps.slice(0, 20), raw,
    lang: clean(document.documentElement.lang), viewport: metas(document, 'viewport')[0] || '',
    hreflang: [...document.querySelectorAll('link[rel~="alternate" i][hreflang]')].map((l) => ({ lang: clean(l.getAttribute('hreflang')), href: abs(l.getAttribute('href') || '') })),
    headings, links, images, schema, social, wordCount: words.length, pageWords: wordsOf(clean(linesOf(document.body, CODE))).length,
    text: lines.replace(/ *\n[\n ]*/g, '\n').trim().slice(0, 400000), intro
  };
})();
