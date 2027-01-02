// Runs inside the page being checked. It only reads; it never changes the page.
(async () => {
  // Sliders copy their slides so they can loop. The copies are not real content.
  const COPY = '[class*=owl-item].cloned,.swiper-slide-duplicate,.slick-cloned,.splide__slide--clone,.glide__slide--clone,.tns-slide-cloned,.bx-clone';
  // The WordPress admin bar is only visible to logged-in users, so it is never part of the check.
  const real = (e) => !e.closest('#wpadminbar,' + COPY);
  // Review widgets add links that the website owner cannot edit.
  const WIDGET = '.ti-widget,.trustpilot-widget,.jdgm-widget,.yotpo,.rplg,.sk-ww-google-reviews,[class*=elfsight-app],#sb_instagram,.sbi,#cff,[data-bv-show],#BVRRContainer,.bv-cleanslate,.spr-container,#stamped-main-widget,#looxReviews,[data-oke-widget]';
  const SKIP = COPY + ',#wpadminbar,script,style,noscript,template,svg,iframe,object,nav,footer,aside,select,textarea,[role=navigation],[role=contentinfo],[aria-hidden=true],#onetrust-consent-sdk,#CybotCookiebotDialog,#cookie-law-info-bar,.cookie-banner,.cookie-notice,[role=tooltip],' +
    // Trustindex adds dates, tooltips and buttons to its reviews only after they scroll into view.
    '.ti-with-tooltip,.ti-verified-tooltip,.ti-read-more,[id^=describedby_item]';
  // For the whole-page count, only code, slider copies and the admin bar are left out.
  const CODE = COPY + ',#wpadminbar,script,style,noscript,template,svg,iframe,object';
  // Some themes do not use the nav, aside and footer tags, so their menus are found by common class names.
  const MENU = '[class*="menu-item-type-"],.navbar,.nav-menu,.widget_nav_menu,.widget_categories,#sidebar,.sidebar,.widget-area,#footer,.site-footer,.footer';
  const inMenu = (el) => { const m = el.closest(MENU); return !!m && !m.querySelector('h1'); };
  const BLOCK = 'p,div,li,h1,h2,h3,h4,h5,h6,td,th,dt,dd,section,article,main,header,blockquote,figcaption,button,label,pre,address,summary,body';
  const clean = (s) => (s || '').replace(/\s+/g, ' ').trim();
  // Lazy loading plugins keep a copy of the image code in a noscript tag. Visitors never see it, so it is not text.
  // Texts that the page shows as separate blocks get a space between them.
  const own = (el) => {
    if (!el.firstElementChild) return clean(el.textContent);
    let out = '', last = null;
    const walker = document.createTreeWalker(el, 5, { acceptNode: (n) => n.nodeType === 3 ? 1 : n.matches('noscript,script,style,template') ? 2 : n.localName === 'br' ? 1 : 3 });
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      if (n.nodeType === 1) { out += ' '; continue; }
      let box = n.parentElement;
      while (box !== el && /^(inline|contents|none)/.test(getComputedStyle(box).display)) box = box.parentElement;
      // "Shop" and a badge "Visit Our Shop" are two texts, but the parts of "WordPress" in two colors are one word.
      const two = /\p{L}{3}$/u.test(out) && (/inline-(block|flex)/.test(getComputedStyle(n.parentElement).display) ? /^\p{L}{3}/u.test(n.data) : n.parentElement !== el && /\p{Ll}$/u.test(out) && /^\p{Lu}\S*\s+\S/u.test(n.data));
      if (last && (box !== last || two)) out += ' ';
      last = box;
      out += n.data;
    }
    return clean(out);
  };
  // Some plugins write "&amp;" in schema names.
  const decodeOnce = (s) => s.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#0?39;|&apos;/g, "'").replace(/&#(\d{2,6});/g, (all, n) => +n < 1114112 ? String.fromCodePoint(+n) : all);
  const decode = (s) => decodeOnce(decodeOnce(s)); // Some names are coded twice.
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
      if (skip !== CODE && n.matches(MENU) && !n.querySelector('h1')) return 2;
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
    if (pick && wordsOf(textOf(pick)).length >= 50) return pick;
    // Themes without these tags: the article is the one box with a common name that has most of the text.
    const NAMES = '.entry-content,.post-content,.article-content,[itemprop=articleBody]';
    const boxes = [...doc.querySelectorAll(NAMES)].filter((x) => !x.parentElement.closest(NAMES));
    if (boxes.length !== 1) return doc.body;
    const size = wordsOf(textOf(boxes[0])).length;
    if (size < 150 || size < wordsOf(textOf(doc.body)).length * 0.4) return doc.body;
    // Take the H1 too, when it is in the same column.
    const h1 = doc.querySelector('h1');
    let box = boxes[0];
    while (h1 && !box.contains(h1) && box !== doc.body) box = box.parentElement;
    return box === doc.body || box.querySelector(MENU) ? boxes[0] : box;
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

  // Page speed for this visit. Chrome keeps these numbers, so they can be read after the page has loaded.
  function entries(type) {
    return new Promise((done) => {
      const all = [];
      try {
        const o = new PerformanceObserver((l) => all.push(...l.getEntries()));
        o.observe({ type, buffered: true });
        setTimeout(() => { all.push(...o.takeRecords()); o.disconnect(); done(all); }, 250);
      } catch { done(all); }
    });
  }
  async function speedOf(nav) {
    const [lcps, shifts] = await Promise.all([entries('largest-contentful-paint'), entries('layout-shift')]);
    const lcp = lcps[lcps.length - 1], fcp = performance.getEntriesByName('first-contentful-paint')[0];
    // Google counts the worst group of shifts: at most 1 second apart and 5 seconds long. Shifts right after a click do not count.
    let cls = 0, sum = 0, first = 0, last = 0;
    shifts.filter((x) => !x.hadRecentInput).sort((a, b) => a.startTime - b.startTime).forEach((x) => {
      if (sum && x.startTime - last < 1000 && x.startTime - first < 5000) sum += x.value; else { sum = x.value; first = x.startTime; }
      last = x.startTime; cls = Math.max(cls, sum);
    });
    const start = nav ? nav.activationStart || 0 : 0;
    const el = lcp && lcp.element;
    const states = performance.getEntriesByType('visibility-state');
    return {
      lcp: lcp ? Math.max(0, Math.round(lcp.startTime - start)) : null, cls: Math.round(cls * 1000) / 1000,
      fcp: fcp ? Math.max(0, Math.round(fcp.startTime - start)) : null, // Under 5 ms means that Chrome used a saved copy, so the server was not measured.
      ttfb: nav && nav.responseStart - start >= 5 ? Math.max(0, Math.round(nav.responseStart - start)) : null,
      hidden: !!states.length && states[0].name === 'hidden' && !start,
      item: el ? { tag: el.localName, text: lcp.url ? '' : clean(el.textContent).slice(0, 90), src: (lcp.url || '').slice(0, 600), lazy: el.localName === 'img' && el.loading === 'lazy' } : null,
      blocking: performance.getEntriesByType('resource').filter((x) => x.renderBlockingStatus === 'blocking').map((x) => ({ src: x.name.slice(0, 300), type: /\.css([?#]|$)/i.test(x.name) || x.initiatorType === 'link' ? 'CSS' : 'JavaScript' })).slice(0, 60)
    };
  }

  const root = rootOf(document);
  const lines = linesOf(root);
  const text = clean(lines);
  const words = wordsOf(text);

  // First 50 words: start at the first real paragraph after the H1.
  const h1 = document.querySelector('h1');
  const paras = [...(root || document).querySelectorAll('p')].filter((p) =>
    (!h1 || (h1.compareDocumentPosition(p) & 4)) && !p.closest('nav,footer,aside,form') && wordsOf(clean(p.textContent)).length >= 8);
  // Skip lines such as "Published 1 May, 10 min read" above an article: the opening paragraph is made of sentences.
  const info = (t) => /\b(min(ute)?s?\.? read|reading time)\b/i.test(t) || (t.length < 120 && /^(published|updated|posted|last updated|written by|by )/i.test(t) && !/[.!?]$/.test(t));
  const para = paras.find((p) => { const t = clean(p.textContent); return !info(t) && (/[.!?:…।。！？]["'”’)\]]*$/.test(t) || t.length > 150); }) || paras.find((p) => !info(clean(p.textContent))) || paras[0];
  // Labels and buttons of a form between two paragraphs are not part of the opening text.
  const flow = clean(linesOf(root, SKIP + ',form,' + WIDGET)) || text;
  // The page's own text, without the reviews and feeds that other services add.
  const ownLines = linesOf(root, SKIP + ',' + WIDGET);
  let introSource = flow;
  if (para) {
    const start = clean(para.textContent);
    const at = flow.indexOf(start.slice(0, 60));
    introSource = at >= 0 ? flow.slice(at) : start;
  }
  const spaced = !((introSource.match(UNSPACED) || []).length > introSource.length * 0.2);
  const intro = wordsOf(introSource).slice(0, 50).join(spaced ? ' ' : '');

  const headings = [...document.querySelectorAll('h1,h2,h3,h4,h5,h6')].filter(real).map((el) => ({
    level: +el.localName[1],
    text: own(el) || clean([...el.querySelectorAll('img[alt]')].map((i) => i.alt).join(' ')),
    hidden: el.checkVisibility ? !el.checkVisibility() : false
  }));

  const bare = (h) => h.replace(/^www\./, '');
  const here = bare(location.hostname);
  // Many sites use links without an address as buttons, such as a menu icon, "Go to top" or a language flag.
  const BUTTON = /menu|toggle|scroll|like|vote|thumb|bookmark|top\b|close|open|slide|prev|next|tab\b|tabs|accordion|collapse|dropdown|popup|modal|share|print|lang|translat|flag|cart|search|filter|cookie|consent|more-desc|load-more|show-more|nav-link|gallery|lightbox|zoom|enlarge|expand|wishlist|compare|quick-?view|review|stock/i;
  const isButton = (a) => /^\s*javascript:/i.test(a.getAttribute('href')) || a.matches('[role=button],[role=tab],[role=menuitem],[onclick],[aria-expanded],[aria-controls],[aria-haspopup],[data-toggle],[data-bs-toggle]') ||
    BUTTON.test(a.id + ' ' + (a.getAttribute('class') || '')) || !root.contains(a) || !!a.closest('nav,footer,[role=navigation]') || !!(a.closest('header') && !a.closest('main,article'));
  const links = [...document.querySelectorAll('a[href]')].filter((a) => a.namespaceURI === 'http://www.w3.org/1999/xhtml' && real(a)).map((a) => {
    const raw = a.getAttribute('href').trim();
    const href = abs(raw);
    const label = own(a) || clean(a.getAttribute('aria-label')) || clean([...new Set([...a.querySelectorAll('img[alt]')].map((i) => clean(i.alt)))].join(' ')) ||
      clean([...a.querySelectorAll('svg title')].map((t) => t.textContent).join(' ')) || clean(a.title) ||
      (a.getAttribute('aria-labelledby') ? 'labelled' : '');
    let kind = 'other';
    if (raw === '' || raw === '#' || /^javascript:/i.test(raw)) kind = isButton(a) ? 'button' : 'empty';
    else if (/^https?:/i.test(href)) {
      const host = bare(new URL(href).hostname);
      kind = host === here || host.endsWith('.' + here) || here.endsWith('.' + host) ? 'internal' : 'external';
      if (kind === 'internal' && raw.startsWith('#')) kind = !label && isButton(a) ? 'button' : 'jump';
    }
    const rel = (a.getAttribute('rel') || '').toLowerCase();
    // Helps people find a link that has no text or no address.
    const hint = kind === 'empty' || kind === 'button' || !label ? (a.id ? '#' + a.id : [...a.classList].slice(0, 2).map((c) => '.' + c).join('')) || clean(a.title) : '';
    return { href: kind === 'empty' || kind === 'button' ? raw || '(empty)' : href || raw, hint, text: label.slice(0, 160), kind, widget: !!a.closest(WIDGET), nofollow: /\b(nofollow|ugc|sponsored)\b/.test(rel),
      content: !!root && root.contains(a) && !inMenu(a) && !a.closest('nav,footer,aside,[role=navigation]') && !(a.closest('header') && !a.closest('main,article')) };
  });

  // An image without a size can push the text down while it loads. A size set in CSS is fine too.
  const noSize = (img, box) => {
    if (!box.width || !box.height || (img.getAttribute('width') && img.getAttribute('height')) || img.closest(WIDGET)) return false;
    const css = getComputedStyle(img);
    if (/absolute|fixed/.test(css.position) || !/^auto$/.test(css.aspectRatio || 'auto')) return false;
    try { return img.computedStyleMap().get('height').toString() === 'auto'; } catch { return false; }
  };
  // For images with a srcset, Chrome gives the size after scaling. The srcset says how wide the file really is.
  const fileSize = (img) => {
    const w = img.naturalWidth, h = img.naturalHeight;
    if (!w || !img.currentSrc) return { w, h };
    const sets = [...(img.parentElement && img.parentElement.localName === 'picture' ? img.parentElement.querySelectorAll('source[srcset]') : []), img].map((x) => x.getAttribute('srcset') || '');
    for (const set of sets) {
      for (const [, url, size, unit] of set.matchAll(/([^\s,]\S*)\s+([\d.]+)([wx])\s*(?=,|$)/g)) {
        if (!(+size > 0) || abs(url) !== img.currentSrc) continue;
        const scale = unit === 'w' ? +size / w : +size;
        return { w: Math.round(w * scale), h: Math.round(h * scale) };
      }
    }
    return { w, h };
  };
  const images = [...document.querySelectorAll('img')].filter(real).map((img) => {
    const box = img.getBoundingClientRect(), size = fileSize(img);
    let src = img.currentSrc || img.src || '';
    // Some sites show a placeholder first and keep the real address in a data attribute.
    const file = src.startsWith('data:') ? '' : src.split(/[?#]/)[0].split('/').pop();
    const later = [...img.attributes].filter((x) => x.name.startsWith('data-')).map((x) => x.value.trim().split(/[\s,]+/)[0]).find((v) => /\.(jpe?g|png|webp|avif|gif|svg)([?#]|$)/i.test(v));
    const holder = !!later && abs(later) !== src && (!file || /lazy|load|blank|placeholder|spacer|transparent|pixel|1x1/i.test(file));
    const empty = !src && !!img.getAttribute('data-src'); // Not loaded yet, and the address has no file type.
    if (holder || !src) src = later ? abs(later) : img.getAttribute('data-src') || '';
    const svg = /\.svg(\?|#|$)/i.test(src) || src.startsWith('data:image/svg');
    return { src: src.slice(0, 600), widget: !!img.closest(WIDGET), alt: img.getAttribute('alt'),
      decorative: ['presentation', 'none'].includes(img.getAttribute('role')) || !!img.closest('[aria-hidden=true]') || !!img.getAttribute('aria-label'),
      // Lazy images load only when they come near the screen, so their size is unknown until then.
      noSize: noSize(img, box),
      waiting: box.width > 0 && (holder || empty || (img.loading === 'lazy' && !img.complete)),
      w: holder ? 0 : size.w, h: holder ? 0 : size.h, shown: Math.round(box.width),
      broken: !holder && !!(img.getAttribute('src') || img.currentSrc) && !svg && img.complete && img.naturalWidth === 0,
      big: !holder && !svg && box.width > 0 && size.w >= box.width * 3 && size.w - box.width >= 400 };
  }).filter((i) => i.src && !(i.w === 1 && i.h === 1));

  const schema = { types: [], errors: [], items: [] };
  const nodes = [];
  const addType = (o) => {
    if (Array.isArray(o)) return o.forEach(addType);
    if (!o || typeof o !== 'object') return;
    if (o['@type']) schema.types.push(...[].concat(o['@type']).map(String));
    Object.entries(o).forEach(([k, v]) => { if (k !== '@type' && v && typeof v === 'object') addType(v); });
  };
  const topLevel = (o) => {
    if (Array.isArray(o)) return o.forEach(topLevel);
    if (!o || typeof o !== 'object') return;
    if (o['@graph']) topLevel(o['@graph']);
    if (o['@type']) nodes.push(o);
  };
  document.querySelectorAll('script[type="application/ld+json" i]').forEach((s) => {
    const code = s.textContent.replace(/^\s*(\/\*\s*)?<!\[CDATA\[(\s*\*\/)?/, '').replace(/(\/\*\s*)?\]\]>(\s*\*\/)?\s*$/, '').replace(/^\s*<!--/, '').replace(/-->\s*$/, '').trim();
    if (!code) return;
    try { const j = JSON.parse(code); addType(j); topLevel(j); } catch (e) { schema.errors.push(String(e.message).slice(0, 160)); }
  });
  // Plugins often describe one thing in two places with the same @id. Google reads them together, so Rankuva does too.
  const joined = new Map(), list = [];
  nodes.forEach((o) => {
    const old = o['@id'] && joined.get(o['@id']);
    if (old) { old['@type'] = [...new Set([].concat(old['@type'], o['@type']))]; Object.entries(o).forEach(([k, v]) => { if (!(k in old)) old[k] = v; }); return; }
    const copy = { ...o };
    if (o['@id']) joined.set(o['@id'], copy);
    list.push(copy);
  });
  // Reads the fields of schema that is written in the HTML tags (microdata).
  const micro = (el) => {
    const o = { '@type': el.getAttribute('itemtype').trim().split(/\s+/).map((t) => t.split(/[/#]/).pop()) };
    el.querySelectorAll('[itemprop]').forEach((p) => {
      if (p.parentElement.closest('[itemscope]') !== el) return;
      const v = p.hasAttribute('itemscope') ? (p.hasAttribute('itemtype') ? micro(p) : clean(p.textContent)) : p.getAttribute('content') || p.getAttribute('datetime') || p.getAttribute('href') || p.getAttribute('src') || clean(p.textContent);
      p.getAttribute('itemprop').split(/\s+/).forEach((k) => { if (k && !(k in o)) o[k] = v; });
    });
    return o;
  };
  const inTags = [...document.querySelectorAll('[itemscope][itemtype]')].filter((e) => !e.hasAttribute('itemprop')).slice(0, 60).map(micro);
  document.querySelectorAll('[itemtype]').forEach((e) => schema.types.push(...e.getAttribute('itemtype').trim().split(/\s+/).map((t) => t.split(/[/#]/).pop())));
  schema.types = [...new Set(schema.types.filter(Boolean))].slice(0, 60);
  const byId = (v) => (v && typeof v === 'object' && !Array.isArray(v) && v['@id'] && joined.get(v['@id'])) || v;
  [...list.map((o) => [o, 'JSON-LD']), ...inTags.map((o) => [o, 'Microdata'])].slice(0, 80).forEach(([o, format]) => {
    const empty = (v) => v === '' || v === null || v === undefined || (Array.isArray(v) && !v.length);
    let json = JSON.stringify(o, null, 2);
    if (json.length > 30000) json = json.slice(0, 30000) + '\n… (cut, too long to show)';
    schema.items.push({ types: [].concat(o['@type']).map((t) => String(t).split(/[/#]/).pop()), format, props: Object.keys(o).filter((k) => !k.startsWith('@') && !empty(o[k])), name: typeof o.name === 'string' ? clean(decode(o.name)).slice(0, 120) : typeof o.headline === 'string' ? clean(decode(o.headline)).slice(0, 120) : '', json });
  });

  // ---------- Local business details ----------
  const pageLines = linesOf(document.body, CODE).replace(/ *\n[\n ]*/g, '\n');
  const pageText = clean(pageLines);
  const BIZ = /Business|Contractor|Plumber|Electrician|Locksmith|Painter|Dentist|Physician|Attorney|LegalService|Notary|Restaurant|Bakery|Cafe|CoffeeShop|BarOrPub|Winery|Store|Shop|Salon|Spa|Gym|Hotel|Motel|Resort|Hostel|Lodging|Pharmacy|Hospital|Clinic|Optician|Library|ChildCare|DryCleaning|Laundry|RealEstateAgent|TravelAgency|InsuranceAgency|AccountingService|FinancialService|BankOrCreditUnion|MovingCompany|SelfStorage|AutoRepair|AutoDealer|AutoBodyShop|AutoWash|GasStation|ProfessionalService|EmergencyService|VeterinaryCare|MedicalOrganization|SportsActivityLocation|TouristInformationCenter|EmploymentAgency|AnimalShelter/;
  const all = [...list, ...inTags], typesOf = (o) => [].concat(o['@type']).map((t) => String(t).split(/[/#]/).pop());
  const most = (l) => l.sort((a, b) => Object.keys(b).length - Object.keys(a).length)[0];
  const biz = most(all.filter((o) => typesOf(o).some((t) => BIZ.test(t)))), org = most(all.filter((o) => typesOf(o).includes('Organization')));
  const who = biz || org || {};
  const str = (v) => { v = byId([].concat(v)[0]); return typeof v === 'string' || typeof v === 'number' ? clean(decode(String(v))) : v && typeof v === 'object' ? clean(decode(String(v.name || v['@value'] || ''))) : ''; };
  const addr = byId([].concat(who.address || [])[0]);
  const parts = addr && typeof addr === 'object' ? { street: str(addr.streetAddress), city: str(addr.addressLocality), region: str(addr.addressRegion), zip: str(addr.postalCode) } : { street: '', city: '', region: '', zip: '' };
  const contact = byId([].concat(who.contactPoint || [])[0]) || {};
  const spec = [].concat(who.openingHoursSpecification || []).map(byId).filter((x) => x && x.opens);
  const day = (d) => String(d).split('/').pop().slice(0, 3);
  const hoursText = [].concat(who.openingHours || []).map(String).join(', ') || spec.map((x) => [].concat(x.dayOfWeek || []).map((d) => day(d && d['@id'] || d)).join(', ') + ' ' + str(x.opens).slice(0, 5) + '–' + str(x.closes).slice(0, 5)).join('; ');
  const hrefs = [...document.querySelectorAll('a[href]')].filter(real).map((a) => a.href);
  const frames = [...document.querySelectorAll('iframe')].map((f) => f.getAttribute('src') || f.getAttribute('data-src') || f.getAttribute('data-lazy-src') || f.getAttribute('data-litespeed-src') || '');
  const unique = (l) => [...new Set(l.filter(Boolean))];
  const digits = (t) => t.replace(/\D/g, '');
  const tels = unique(hrefs.filter((x) => /^tel:/i.test(x)).map((x) => { try { return decodeURIComponent(x.slice(4)).trim(); } catch { return x.slice(4); } }));
  const typed = unique((pageText.match(/(?:\+\d{1,3}[\s.-]?)?(?:\(\d{2,4}\)|\b\d{3})[\s.-]?\d{3,4}[\s.-]\d{3,4}\b/g) || []).map((x) => x.trim())).filter((x) => digits(x).length >= 9 && digits(x).length <= 14);
  const street = pageLines.match(/\b\d{1,6}[A-Za-z]?(?:-\d{1,5})? (?:[NSEW]\.? )?[\p{L}\d][\p{L}\d.'’ -]{1,40}?\b(?:street|st|avenue|ave|road|rd|boulevard|blvd|drive|dr|lane|ln|court|ct|place|pl|parkway|pkwy|highway|hwy|way|terrace|ter|circle|cir|square|sq|broadway|turnpike|tpke)\b\.?[^\n]{0,50}?(?:\n?[^\n]{0,40}?\b[A-Z]{2}\.?,? \d{5}(?:-\d{4})?|\n?[^\n]{0,40}?\b[A-Z]{1,2}\d[A-Z\d]? ?\d[A-Z]{2}\b)/iu);
  const tag = [...document.querySelectorAll('address')].filter(real).map((e) => textOf(e) || clean(e.textContent)).find((t) => /\d/.test(t) && t.length < 200);
  const simple = (t) => t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\bstreet\b/g, 'st').replace(/\bavenue\b/g, 'ave').replace(/\broad\b/g, 'rd').replace(/\bboulevard\b/g, 'blvd').replace(/\bdrive\b/g, 'dr').replace(/\bsuite\b/g, 'ste').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  const onPage = (t) => !!t && simple(pageText).includes(simple(t));
  const mapHost = /(google\.[a-z.]+\/maps|maps\.google\.|goo\.gl\/maps|maps\.app\.goo\.gl)/i;
  const NETS = [['Facebook', /(^|\.)facebook\.com$/], ['Instagram', /(^|\.)instagram\.com$/], ['LinkedIn', /(^|\.)linkedin\.com$/], ['X', /(^|\.)(twitter|x)\.com$/], ['YouTube', /(^|\.)youtube\.com$/], ['TikTok', /(^|\.)tiktok\.com$/], ['Pinterest', /(^|\.)pinterest\.[a-z.]+$/], ['Yelp', /(^|\.)yelp\.[a-z.]+$/], ['BBB', /(^|\.)bbb\.org$/], ['Angi', /(^|\.)(angi|angieslist)\.com$/], ['Houzz', /(^|\.)houzz\.[a-z.]+$/], ['Thumbtack', /(^|\.)thumbtack\.com$/], ['HomeAdvisor', /(^|\.)homeadvisor\.com$/], ['Nextdoor', /(^|\.)nextdoor\.com$/], ['Trustpilot', /(^|\.)trustpilot\.com$/], ['Tripadvisor', /(^|\.)tripadvisor\.[a-z.]+$/]];
  // Share buttons and single posts are not profiles.
  const profile = (u) => { try { const x = new URL(u); if (x.pathname.length < 2 || /\/(sharer?|share-offsite|sharearticle|intent|pin\/create|p|reel|reels|posts|watch|embed|status|hashtag|explore)(\/|\.|$)/i.test(x.pathname) || /[?&](u|url|text)=/.test(x.search)) return ''; const n = NETS.find(([, re]) => re.test(x.hostname)); return n ? n[0] : ''; } catch { return ''; } };
  const same = [].concat(who.sameAs || []).filter((u) => typeof u === 'string');
  const profiles = NETS.map(([name]) => ({ name, page: hrefs.find((u) => profile(u) === name) || '', schema: same.find((u) => profile(u) === name) || '' })).filter((x) => x.page || x.schema);
  const area = [].concat(who.areaServed || []).map(str).filter(Boolean).slice(0, 40);
  // Opening hours are a short line. "I reply within 24 hours" is not one.
  const hoursLines = pageLines.split('\n').filter((l) => l.length <= 110 && !/\b(reply|respond|response|within|contact you|get back|days? a week ago)\b/i.test(l)).join('\n');
  const hoursPage = hoursLines.match(/[^\n]*(?:\b(?:mon|tue|wed|thu|fri|sat|sun)[a-z]*\b|\bdaily\b|\bevery ?day\b|\bopen\b)[^\n]*\n?[^\n]{0,40}?\d{1,2}(?::\d{2})? ?(?:a\.?m\.?|p\.?m\.?)?\s?(?:-|–|—|to)\s?\d{1,2}(?::\d{2})? ?(?:a\.?m|p\.?m)?[^\n]*/i) || hoursLines.match(/[^\n]*\b(?:24\/7|24 hours)\b[^\n]*/i);
  const name = str(who.name);
  // "Example Contractor - Kitchens in Austin" counts when the page says "Example Contractor".
  const shortName = name.split(/\s+[-\u2013\u2014|:\u00b7]\s+|\s*\|\s*|:\s+/)[0].trim();
  const mainName = shortName !== name && shortName.length >= 6 && !onPage(name) && onPage(shortName) ? shortName : '';
  const local = {
    business: !!biz, news: all.some((o) => typesOf(o).some((t) => /^(NewsMediaOrganization|Newspaper)$/.test(t))), organization: !!org, type: biz ? typesOf(biz).filter((t) => t !== 'Organization')[0] || '' : '',
    name: { schema: name, page: onPage(name), main: mainName, site: onPage(metas(document, 'og:site_name')[0]) ? clean(metas(document, 'og:site_name')[0]) : '' },
    phone: { schema: str(who.telephone) || str(contact.telephone), links: tels.slice(0, 20), page: typed.slice(0, 20) },
    email: { schema: str(who.email).replace(/^mailto:/i, '') || str(contact.email), page: unique([...hrefs.filter((x) => /^mailto:/i.test(x)).map((x) => { try { return decodeURIComponent(x.slice(7).split('?')[0]); } catch { return ''; } }), ...(pageText.match(/[\w.+-]+@[\w-]+(?:\.[\w-]+)*\.[a-z]{2,}/gi) || [])].map((x) => x.toLowerCase())).slice(0, 10) },
    address: { schema: typeof addr === 'string' ? clean(addr) : [parts.street, parts.city, [parts.region, parts.zip].filter(Boolean).join(' ')].filter(Boolean).join(', '), ...parts, found: clean((street && street[0]) || tag || '').slice(0, 200), match: parts.street ? onPage(parts.street) : typeof addr === 'string' && onPage(addr) },
    hours: { schema: hoursText.slice(0, 300), page: clean(hoursPage ? hoursPage[0] : '').slice(0, 160) },
    mapEmbed: frames.find((u) => mapHost.test(u)) || '', mapLink: hrefs.find((u) => mapHost.test(u)) || str(who.hasMap),
    review: hrefs.find((u) => /g\.page\/r\/|search\.google\.com\/local\/writereview/i.test(u)) || '',
    profiles, area, // SEO plugins put og:type "article" on normal pages too, so it only counts together with other signs.
    article: schema.types.some((t) => /^(Article|BlogPosting|NewsArticle|TechArticle)$/.test(t)) || document.body.classList.contains('single-post') || (/article/i.test(metas(document, 'og:type')[0] || '') && !!metas(document, 'article:published_time')[0] && !document.body.classList.contains('page'))
  };

  // ---------- What the website is built with ----------
  // Only clear signs count, such as the generator tag or the addresses of the site's own files. Otherwise the name stays empty.
  const files = [...document.querySelectorAll('script[src],link[rel~="stylesheet" i][href],link[rel~="preload" i][href],link[rel~="modulepreload" i][href]')].map((e) => e.src || e.href).join('\n');
  const maker = metas(document, 'generator').join(' | ');
  const has = (q) => { try { return !!document.querySelector(q); } catch { return false; } };
  // Any other system that names itself in the generator tag, such as "getCommerce 3.0.0", without the version.
  const named = () => metas(document, 'generator').map((g) => clean(g.split(/[;|(,]|https?:/)[0].replace(/\s+v?\d[\w.-]*.*$/i, '').replace(/^(powered|made|created|built) (by|with|in) /i, ''))).find((g) => g.length > 1 && g.length <= 40) || '';
  const known = (list) => (list.find(([, gen, file, el]) => (gen && gen.test(maker)) || (file && file.test(files)) || (el && has(el))) || [''])[0];
  const tech = known([
    ['WordPress', /wordpress|elementor|woocommerce|slider revolution|site kit|wpml|wpbakery|visual composer|divi/i, /\/wp-(content|includes)\//, 'link[rel="https://api.w.org/"]'],
    ['Shopify', /shopify/i, /cdn\.shopify\.com\/s\/files|\/cdn\/shop\/|cdn\/shopifycloud/, 'meta[name="shopify-checkout-api-token"],#shopify-features'],
    ['Wix', /wix\.com/i, /static\.parastorage\.com/],
    ['Squarespace', /squarespace/i, /(assets|static1?|definitions)\.(sqspcdn|squarespace)\.com/],
    ['Webflow', /webflow/i, /website-files\.com\/.*webflow/, 'html[data-wf-site]'],
    ['Framer', /framer/i, /framerusercontent\.com\/sites/],
    ['Hostinger Website Builder', /hostinger/i, /assets\.zyrosite\.com/],
    ['GoDaddy Website Builder', /go ?daddy/i, /img1\.wsimg\.com\/blobby/],
    ['Duda', /\bduda\b/i, /(irp|static|lirp)\.cdn-website\.com/],
    ['Weebly', /weebly/i, /editmysite\.com/],
    ['HubSpot', /hubspot/i, /\/hs-fs\/hub\/|\/_hcms\//],
    ['Joomla', /joomla/i, /\/media\/(jui|system\/js|vendor\/joomla)/],
    ['Drupal', /drupal/i, /\/sites\/(default|all)\/(files|themes|modules)\//, '[data-drupal-selector]'],
    ['Magento', /magento/i, /\/static\/version\d+\//, 'script[type="text/x-magento-init"]'],
    ['PrestaShop', /prestashop/i],
    ['BigCommerce', /bigcommerce/i, /cdn\d+\.bigcommerce\.com/],
    ['OpenCart', /opencart/i, /catalog\/view\/(theme|javascript)\//],
    ['Ghost', /^ghost\b/i],
    ['Blogger', /blogger/i],
    ['Tilda', /tilda/i, /tildacdn\.(com|net)|static\.tildacdn/],
    ['Odoo', /odoo/i, /\/web\/assets\/.*web\.assets_frontend/],
    ['TYPO3', /typo3/i, /\/typo3(temp|conf)\//],
    ['Adobe Experience Manager', null, /\/etc\.clientlibs\//],
    ['Salesforce Commerce Cloud', null, /\/on\/demandware\.static\//],
    ['Quintype', /quintype/i, /\/qlitics\.js/]
  ]) || named() || known([
    ['Next.js', /next\.js/i, /\/_next\/static\//, '#__next,script#__NEXT_DATA__'],
    ['Nuxt', /nuxt/i, /\/_nuxt\//, '#__nuxt'],
    ['Gatsby', /gatsby/i, null, '#___gatsby'],
    ['Astro', /astro/i, /\/_astro\//, 'astro-island'],
    ['SvelteKit', null, /\/_app\/immutable\//],
    ['Docusaurus', /docusaurus/i], ['Hugo', /\bhugo\b/i], ['Jekyll', /jekyll/i], ['Eleventy', /eleventy/i],
    ['Laravel', null, /\/livewire\/livewire/, '[wire\\:id]'],
    ['Angular', null, null, '[ng-version]'],
    ['ASP.NET', null, null, 'input#__VIEWSTATE'],
    ['Vue.js', null, null, '[data-v-app]'],
    ['React', null, null, '[data-reactroot]']
  ]);

  const social = {};
  ['og:title', 'og:description', 'og:image', 'og:type', 'og:url', 'og:site_name', 'twitter:card', 'twitter:title', 'twitter:description', 'twitter:image'].forEach((k) => { social[k] = metas(document, k)[0] || ''; });

  ['og:image', 'twitter:image'].forEach((k) => { if (social[k]) social[k] = abs(social[k]); });

  const nav = performance.getEntriesByType('navigation')[0];
  const [page, robots, speed] = await Promise.all([
    get(location.href.split('#')[0], { cache: 'force-cache' }),
    get(location.origin + '/robots.txt'),
    speedOf(nav)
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
    headings, links, images, schema, social, local, speed, tech, wordCount: words.length, ownWords: wordsOf(clean(ownLines)).length, ownText: ownLines.replace(/ *\n[\n ]*/g, '\n').trim().slice(0, 400000), pageWords: wordsOf(pageText).length,
    text: lines.replace(/ *\n[\n ]*/g, '\n').trim().slice(0, 400000), intro
  };
})();
