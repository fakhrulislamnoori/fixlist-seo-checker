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
    'im ive id youre youll youve youd hes shes theyre theyll theyve weve wed theres heres whats isnt arent wasnt werent dont doesnt didnt cant couldnt wont wouldnt shouldnt hasnt havent thats lets get once while during because until although ' +
    'ও এবং বা আর যে এই সেই এ এর এক একটি কি না তা থেকে জন্য হতে হয় হয়ে হবে হয়েছে করে করা করতে করুন সাথে সঙ্গে দিয়ে নিয়ে মধ্যে তার তাদের আপনার আপনি আমাদের কিন্তু যদি').normalize('NFC').split(' '));
  // "2 hours ago" and "৫ মিনিট আগে" are labels, not keywords.
  const AGO = new RegExp('(?<![\\p{L}\\p{N}])(?:(?:a few|\\d+|an?|one) ?(?:seconds?|secs?|minutes?|mins?|hours?|hrs?|days?|weeks?|months?|years?) ago|[\\d০-৯]+ ?(?:সেকেন্ড|মিনিট|ঘণ্টা|ঘন্টা|দিন|সপ্তাহ|মাস|বছর) আগে)(?![\\p{L}\\p{M}\\p{N}])'.normalize('NFC'), 'giu');
  // Buttons and labels of shops and blogs.
  const LABEL = new RegExp('(?<![\\p{L}\\p{N}])(?:add to (?:cart|wishlist|compare|basket|bag)|view cart|quick view|(?:buy|shop|order) now|(?:read|learn) more|(?:view|see) (?:all|more)(?: results?)?|original price was|current price is|rated [\\d.]+ out of 5|save \\d+ ?%|আরও পড়ুন|আরো পড়ুন)(?![\\p{L}\\p{M}\\p{N}])'.normalize('NFC'), 'giu');
  // The most used phrases of a set number of words. A phrase cannot start or end with a filler word.
  function topPhrases(text, size, max = 10) {
    if (CJK.test(text)) return [];
    const map = new Map(), shown = new Map();
    // Some letters, such as the Bangla "য়", can be typed in two ways. They count as the same letter.
    text.normalize('NFC').replace(AGO, '\n').replace(LABEL, '\n').split(/[\n.!?।;:,()[\]{}|/•·"“”–—]+|\s-\s/).forEach((part) => {
      const w = part.toLowerCase().replace(/[‘’']/g, '').split(/\s+/).map((x) => x.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{M}\p{N}]+$/gu, '')).filter(Boolean);
      for (let i = 0; i + size <= w.length; i++) {
        const p = w.slice(i, i + size);
        if (STOP.has(p[0]) || STOP.has(p[size - 1]) || p.every((x) => !/\p{L}/u.test(x))) continue;
        const k = p.join(' ').replace(/[\u200b-\u200d]/g, '');
        if (!shown.has(k)) shown.set(k, p.join(' '));
        map.set(k, (map.get(k) || 0) + 1);
      }
    });
    return [...map].filter(([, c]) => c > 1).sort((a, b) => b[1] - a[1]).slice(0, max).map(([k, count]) => ({ phrase: shown.get(k), count }));
  }
  // Page text can start with = or +, which a spreadsheet would run as a formula. The quote mark stops that.
  function toCsv(rows) {
    const cell = (v) => { let s = String(v ?? ''); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return '"' + s.replace(/"/g, '""') + '"'; };
    return '\ufeff' + rows.map((r) => r.map(cell).join(',')).join('\r\n');
  }
  const SHORT = Object.fromEntries(('nyc:new york city,ny:new york,nj:new jersey,la:los angeles,sf:san francisco,dc:washington,uk:united kingdom,usa:united states,uae:united arab emirates,' +
    'al:alabama,ak:alaska,az:arizona,ar:arkansas,ca:california,co:colorado,ct:connecticut,de:delaware,fl:florida,ga:georgia,id:idaho,il:illinois,ia:iowa,ks:kansas,ky:kentucky,md:maryland,ma:massachusetts,mi:michigan,mn:minnesota,ms:mississippi,mo:missouri,mt:montana,ne:nebraska,nv:nevada,nh:new hampshire,nm:new mexico,nc:north carolina,nd:north dakota,oh:ohio,pa:pennsylvania,ri:rhode island,sc:south carolina,sd:south dakota,tn:tennessee,tx:texas,ut:utah,vt:vermont,va:virginia,wa:washington,wv:west virginia,wi:wisconsin,wy:wyoming').split(',').map((x) => x.split(':')));
  // The same keyword with the other form of a place: NYC and New York City, TX and Texas.
  // Only whole phrases count, because short forms such as CA or MA mean nothing alone.
  function placeForms(keyword) {
    const k = ' ' + norm(keyword) + ' ', out = [];
    if (k.trim().split(' ').length < 2) return out;
    Object.entries(SHORT).forEach(([a, b]) => [[a, b], [b, a]].forEach(([from, to]) => {
      if (!k.includes(' ' + from + ' ') || k.trim() === from) return;
      // "New York City" has its own short form, so do not turn it into "NY City".
      if (from === 'new york' && k.includes(' new york city ')) return;
      const name = (x) => x === a ? x.toUpperCase() : x.replace(/(^|\s)\p{L}/gu, (c) => c.toUpperCase());
      out.push({ phrase: k.replace(' ' + from + ' ', ' ' + to + ' ').trim(), from: name(from), to: name(to) });
    }));
    return out;
  }
  const placeForm = (text, keyword) => placeForms(keyword).find((f) => countKeyword(text, f.phrase));
  const placeText = (f) => 'Found with "' + f.to + '" instead of "' + f.from + '".';
  // Singular and plural are close, but not the exact keyword: inspection and inspections, company and companies.
  const single = (w) => w.length < 4 || /(ss|us|is)$/.test(w) ? w : w.replace(/ies$/, 'y').replace(/(s|x|z|ch|sh)es$/, '$1').replace(/s$/, '');
  function pluralForms(text, keyword) {
    const words = norm(text).split(' '), out = [];
    [keyword, ...placeForms(keyword).map((f) => f.phrase)].forEach((phrase) => {
      const need = norm(phrase).split(' ').filter(Boolean).map(single);
      if (!need.length || CJK.test(phrase)) return;
      for (let i = 0; i + need.length <= words.length; i++) if (need.every((w, j) => single(words[i + j]) === w)) out.push(words.slice(i, i + need.length).join(' '));
    });
    return out;
  }
  const pluralForm = (text, keyword) => pluralForms(text, keyword)[0];
  const pluralText = (form) => 'Found as "' + form + '". That is close, but not the exact keyword.';
  function matchKeyword(text, keyword) {
    if (countKeyword(text, keyword)) return 'exact';
    if (placeForm(text, keyword)) return 'place';
    if (pluralForm(text, keyword)) return 'plural';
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

  // Some sites change pages without reloading. When the canonical does not match either, the tags still belong to the page before.
  const plain = (u) => tidyUrl(u).base.replace(/^https?:\/\/(www\.)?/i, '');
  const RELOAD = 'Reload the page, then scan again.';
  const oldTags = (d) => !!d.moved && !(d.canonicals.length === 1 && plain(d.canonicals[0]) === plain(d.url));

  function indexing(d) {
    if (d.status >= 400) return { ok: false, reason: 'The page returns error code ' + d.status + '.', fix: 'Make the page load normally (code 200), or redirect it to a page that works.' };
    if (hasNoindex(d.robots) && !(oldTags(d) && d.raw && !hasNoindex(d.raw.robots))) return { ok: false, reason: 'A robots tag on the page says "noindex".', fix: 'If this page should appear in Google, remove "noindex" from the robots meta tag. In WordPress, check your SEO plugin and Settings > Reading.' };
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
  // Says in plain words what is wrong with a link, and how to fix it.
  function linkHelp(l) {
    const type = linkIssue(l);
    if (type === 'No address') return { type, why: 'These links have no real address, so they do not open a page.', fix: 'Add the address of the page it should open, or remove the link.' };
    if (type === 'No text') return { type, why: 'These links have no text, so people who use screen readers and Google cannot tell where they go.', fix: 'Add text. If the link is an icon or an image, add an aria-label or alt text.' };
    if (type === 'Weak text') return { type, why: 'These words do not say what the link opens.', fix: 'Use words that describe the page. For example, "See our customer reviews" is better than "Read more".' };
    return null;
  }
  // In scripts such as Bangla, Hindi, Thai or Japanese a number of characters says little, so the width decides.
  function descriptionFit(text, width) {
    const other = ((text || '').match(/[\u0900-\u0dff\u0e00-\u0eff\u1000-\u109f\u1780-\u17ff\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]/g) || []).length;
    if (!width || other < (text || '').length * 0.3) return '';
    return width > 960 ? 'long' : width < 640 ? 'short' : 'good';
  }
  // Twice the shown width keeps an image sharp on phones and good screens.
  // Only for the person who runs the check. The client report leaves it out.
  const SCROLL = 'Scroll to the bottom of the page, then click Scan again.';
  const allPassed = (checks) => {
    const big = checks.find((c) => c.id === 'big');
    if (checks.some((c) => c.found.includes(RELOAD))) return 'No problems were found, but some tags were not checked. Content quality, backlinks and rankings are not checked.';
    return (big && big.status === 'info' ? 'No problems were found, but ' + big.found : 'This page passed all Rankuva checks.') + ' Content quality, backlinks and rankings are not checked.';
  };
  const goodWidth = (i) => Math.ceil(i.shown * 2 / 10) * 10;
  // What to say about the real size of a sharing image.
  function shareImage(w, h) {
    const small = w < 600 || h < 315, off = Math.abs(w / h - 1.91) > 0.25;
    return { status: small || w < 1200 || off ? 'warn' : 'pass', text: 'The image is ' + w + ' × ' + h + ' px. ' + (small ? 'It is too small for a large preview. Use 1200 × 630 px.' : off ? 'Parts of it get cut off. The best size is 1200 × 630 px.' : w < 1200 ? 'It works, but 1200 × 630 px looks sharper.' : 'That is a good size.') };
  }
  // Turns a schema value into one readable line for the report.
  function schemaValue(v, depth = 0) {
    if (v === null || v === undefined) return '';
    if (typeof v !== 'object') return String(v).replace(/<[^>]+>/g, ' ').replace(/&(amp;)+/g, '&').replace(/&nbsp;/g, ' ').replace(/&#(\d+);/g, (all, n) => +n > 31 && +n < 1114112 ? String.fromCodePoint(+n) : all).replace(/&quot;/g, '"').replace(/\s+/g, ' ').trim();
    if (Array.isArray(v)) { const all = v.map((x) => schemaValue(x, depth)).filter(Boolean); return all.slice(0, 12).join(depth ? ', ' : '; ') + (all.length > 12 ? ' and ' + (all.length - 12) + ' more' : ''); }
    const keys = Object.keys(v).filter((k) => !k.startsWith('@')), type = [].concat(v['@type'] || []).map((t) => String(t).split(/[/#]/).pop()).join(', ');
    if ('@value' in v) return schemaValue(v['@value'], depth);
    if (!keys.length) return v['@id'] ? 'Linked to ' + v['@id'] : type;
    if (depth > 1) return schemaValue(v.name || v.headline || type, depth);
    return (type ? type + ': ' : '') + keys.map((k) => { const x = schemaValue(v[k], depth + 1); return x && (k === 'name' ? x : k + ' ' + x); }).filter(Boolean).join(', ');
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

  // ---------- Schema ----------
  // What Google asks for in its guides. "a|b" means one of them is enough.
  const BUSINESS = /Business|Contractor|Plumber|Electrician|Locksmith|Painter|Dentist|Physician|Attorney|LegalService|Notary|Restaurant|Bakery|Cafe|CoffeeShop|BarOrPub|Winery|Store|Shop|Salon|Spa|Gym|Hotel|Motel|Resort|Hostel|Lodging|Pharmacy|Hospital|Clinic|Optician|Library|ChildCare|DryCleaning|Laundry|RealEstateAgent|TravelAgency|InsuranceAgency|AccountingService|FinancialService|BankOrCreditUnion|MovingCompany|SelfStorage|AutoRepair|AutoDealer|AutoBodyShop|AutoWash|GasStation|ProfessionalService|EmergencyService|VeterinaryCare|MedicalOrganization|SportsActivityLocation|TouristInformationCenter|EmploymentAgency|AnimalShelter/;
  const NOT_LOCAL = /^(Online|Business(Event|Audience|Function))/;
  const isBusiness = (t) => BUSINESS.test(t) && !NOT_LOCAL.test(t);
  const RULES = {
    LocalBusiness: [['name', 'address'], ['telephone', 'url', 'openingHoursSpecification|openingHours', 'geo', 'priceRange']],
    Organization: [[], ['name', 'url', 'logo', 'sameAs', 'telephone|contactPoint', 'address']],
    Article: [[], ['headline', 'image', 'datePublished', 'dateModified', 'author']],
    BreadcrumbList: [['itemListElement'], []],
    Product: [['name', 'offers|review|aggregateRating'], ['image', 'description', 'brand', 'sku|gtin|gtin13|gtin12|gtin8|gtin14|mpn']],
    Event: [['name', 'startDate', 'location'], ['endDate', 'description', 'image', 'offers', 'eventStatus', 'organizer', 'performer']],
    VideoObject: [['name', 'thumbnailUrl', 'uploadDate'], ['description', 'contentUrl|embedUrl', 'duration']],
    Recipe: [['name', 'image'], ['recipeIngredient', 'recipeInstructions', 'totalTime|cookTime', 'recipeYield', 'nutrition', 'author', 'description']],
    JobPosting: [['title', 'description', 'datePosted', 'hiringOrganization', 'jobLocation|applicantLocationRequirements'], ['baseSalary', 'employmentType', 'validThrough']],
    Review: [['author', 'itemReviewed', 'reviewRating'], ['datePublished']],
    SoftwareApplication: [['name', 'offers', 'aggregateRating|review'], ['applicationCategory', 'operatingSystem']],
    WebSite: [['name', 'url'], []],
    FAQPage: [['mainEntity'], []],
    ProfilePage: [['mainEntity'], ['dateCreated', 'dateModified']]
  };
  const SAME = { NewsArticle: 'Article', BlogPosting: 'Article', TechArticle: 'Article', MobileApplication: 'SoftwareApplication', WebApplication: 'SoftwareApplication', ProductGroup: '', Corporation: 'Organization', NGO: 'Organization', EducationalOrganization: 'Organization' };
  // Schema names must have the right capital letters.
  const NAMES = [...Object.keys(RULES), ...Object.keys(SAME), ...'WebPage AboutPage ContactPage CollectionPage Person Service Offer AggregateRating Question Answer ImageObject PostalAddress ContactPoint HowTo GeneralContractor RoofingContractor HVACBusiness HousePainter HomeAndConstructionBusiness Plumber Electrician Locksmith MovingCompany ProfessionalService Restaurant Dentist Store'.split(' ')];
  const misspelled = (types) => types.map((t) => !NAMES.includes(t) && NAMES.find((x) => x.toLowerCase() === t.toLowerCase())).find(Boolean) || '';
  const ruleFor = (types) => types.some(isBusiness) ? 'LocalBusiness' : types.map((t) => t in SAME ? SAME[t] : t).find((t) => RULES[t]) || '';
  function schemaReport(items, url) {
    let home = true;
    try { home = !url || new URL(url).pathname === '/'; } catch { /* treat as home */ }
    return (items || []).map((x) => {
      const rule = ruleFor(x.types), inner = rule === 'WebSite' && !home, [need, nice] = (!inner && RULES[rule]) || [[], []];
      const lacks = (l) => l.filter((p) => !p.split('|').some((k) => x.props.includes(k))).map((p) => p.split('|').slice(0, 3).join(' or '));
      const missing = lacks(need), optional = lacks(nice);
      const own = (rule === 'LocalBusiness' || rule === 'Organization') && ['aggregateRating', 'review'].some((k) => x.props.includes(k));
      return { ...x, rule, missing, optional, status: missing.length ? 'fail' : rule ? 'pass' : 'info', note: misspelled(x.types) ? 'Check the spelling: the correct name is ' + misspelled(x.types) + '.' : own ? 'Google does not show stars for reviews that a business publishes about itself.' : inner ? 'Google reads the site name from the home page only, so nothing is required here.' : '' };
    }).sort((a, b) => b.missing.length - a.missing.length || !!b.rule - !!a.rule);
  }

  // ---------- Local SEO ----------
  const PLACES = { ...SHORT, in: 'indiana', or: 'oregon', me: 'maine', hi: 'hawaii', ok: 'oklahoma' };
  const LONG = Object.fromEntries(Object.entries(PLACES).filter(([k]) => k.length === 2 && !['la', 'sf', 'uk'].includes(k)).map(([k, v]) => [v, k]));
  const NYC = ['nyc', 'new york city', 'new york', 'manhattan', 'brooklyn', 'queens', 'bronx', 'staten island'];
  // Finds the business location in a text, and accepts short forms such as NYC or TX.
  function findPlace(text, places) {
    const names = new Set();
    let abbr = [];
    places.map(norm).filter(Boolean).forEach((p) => {
      names.add(p);
      if (NYC.includes(p)) NYC.forEach((x) => names.add(x));
      if (PLACES[p]) { names.delete(p); names.add(PLACES[p]); abbr.push(p.toUpperCase()); }
      if (LONG[p]) abbr.push(LONG[p].toUpperCase());
    });
    const hay = ' ' + norm(text) + ' ';
    const hit = [...names].filter((x) => hay.includes(' ' + x + ' ')).sort((a, b) => b.length - a.length)[0];
    if (hit) { const at = norm(text) === text.toLowerCase() ? text.toLowerCase().indexOf(hit) : -1; return at >= 0 ? text.substr(at, hit.length) : hit === 'nyc' ? 'NYC' : hit.replace(/(^|\s)\p{L}/gu, (c) => c.toUpperCase()); }
    // Two letters such as IN, OR or ME are also normal words, so they must be in capital letters.
    return abbr.find((a) => new RegExp('(^|[^\\p{L}])' + a + '([^\\p{L}]|$)', 'u').test(text)) || '';
  }
  // A business that serves whole countries or works online does not need its own city in the title.
  let countries;
  function servesCountries(area) {
    if (!countries) {
      countries = new Set(['usa', 'us', 'uk', 'uae', 'worldwide', 'global', 'international', 'online', 'remote', 'earth']);
      try {
        const names = new Intl.DisplayNames(['en'], { type: 'region' }), az = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'];
        az.forEach((a) => az.forEach((b) => { const x = names.of(a + b); if (x && x !== a + b) countries.add(norm(x)); }));
      } catch { /* The short list above still works. */ }
    }
    return area.length > 0 && area.every((x) => countries.has(norm(x).replace(/^the /, '')));
  }
  const digits = (t) => String(t || '').replace(/\D/g, '');
  const samePhone = (a, b) => { const x = digits(a), y = digits(b), k = Math.min(x.length, y.length, 10); return k >= 7 && x.slice(-k) === y.slice(-k); };
  function localReport(d, place) {
    const L = d.local;
    if (!L) return null;
    const phones = [...L.phone.links, ...L.phone.page];
    const page = { name: L.name.page, phone: phones[0] || '', address: L.address.match || L.address.found, hours: L.hours.page, email: L.email.page[0] || '' };
    const where = (onPage, inSchema) => onPage && inSchema ? 'both' : onPage ? 'page' : inSchema ? 'schema' : '';
    const agree = L.phone.schema && phones.length ? phones.some((p) => samePhone(p, L.phone.schema)) : null;
    const rows = [
      { id: 'name', label: 'Name', value: L.name.schema || L.name.site || '', where: where(page.name || L.name.main || (!L.name.schema && L.name.site), L.name.schema), as: L.name.main || '' },
      { id: 'phone', label: 'Phone', value: L.phone.schema || page.phone, where: where(page.phone && !(L.phone.schema && agree === false), L.phone.schema), clickable: L.phone.links.length > 0 },
      { id: 'address', label: 'Address', value: L.address.schema || L.address.found, where: where(page.address, L.address.schema) },
      { id: 'email', label: 'Email', value: L.email.schema || page.email, where: where(page.email, L.email.schema) },
      { id: 'hours', label: 'Hours', value: L.hours.schema || L.hours.page, where: where(page.hours, L.hours.schema) }
    ];
    const typed = (place || '').split(',').map((x) => x.trim()).filter(Boolean);
    const auto = [...new Set([L.address.city, ...L.area.map((x) => x.split(',')[0].trim().replace(/^the bronx$/i, 'Bronx')), L.address.region].filter(Boolean))];
    const places = typed.length ? typed : auto;
    const h1 = d.headings.filter((x) => x.level === 1).map((x) => x.text).join(' | ');
    const spots = places.length ? [['Title', d.title], ['H1', h1], ['Description', d.description]].map(([name, text]) => ({ name, found: findPlace(text, places) })) : [];
    return { isLocal: L.business || (!L.news && (/[\p{L}\p{M}]{3}/u.test(L.address.schema) || !!L.address.found) && !!(L.phone.schema || phones.length)), rows, agree, places, typed: typed.length > 0, spots, phones };
  }

  // ---------- Page speed ----------
  const SPEED = { lcp: [2500, 4000], cls: [0.1, 0.25], fcp: [1800, 3000], ttfb: [800, 1800] };
  const speedStatus = (k, v) => v === null || v === undefined ? 'info' : v <= SPEED[k][0] ? 'pass' : v <= SPEED[k][1] ? 'warn' : 'fail';

  const list = (l) => l.length < 3 ? l.join(' and ') : l.slice(0, -1).join(', ') + ' and ' + l[l.length - 1];

  function runChecks(d, keyword, place) {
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
    // Many themes have one H1 for phones and one for computers, with the same text. Only one shows at a time.
    else if (h1s.length > 1 && h1s.filter((h) => !h.hidden).length === 1 && new Set(h1s.map((h) => norm(h.text))).size === 1) add('h1', 'Content', 'Main heading (H1)', 'high', 'pass', 'One H1 shows: "' + h1Text[0].text.slice(0, 90) + '". A hidden copy has the same text, which is usually for phones.');
    else if (h1s.length > 1 && h1s.some((h) => h.added)) {
      const extra = h1s.filter((h) => h.added);
      add('h1', 'Content', 'Main heading (H1)', 'high', 'warn', 'The page has ' + h1s.length + ' H1 headings, but ' + extra.length + (extra.length === 1 ? ' is' : ' are') + ' not in the original HTML' + (extra.length === 1 ? ': ' : ', such as ') + '"' + extra[0].text.slice(0, 60) + '".', extra.length === 1 ? 'Another browser extension or JavaScript may have added it. Turn off other extensions, reload the page and scan again. If it is still there, change it to H2.' : 'JavaScript or another browser extension added them. Turn off other extensions, reload the page and scan again. If they are still there, change them to H2 or H3.');
    } else if (h1s.length > 1) add('h1', 'Content', 'Main heading (H1)', 'high', 'warn', 'The page has ' + h1s.length + ' H1 headings.', 'Keep the most important one as H1 and change the others to H2 or H3.');
    else add('h1', 'Content', 'Main heading (H1)', 'high', 'pass', 'One H1: "' + h1Text[0].text.slice(0, 90) + '"');

    const dl = [...d.description].length, [dMin, dMax] = LIMITS.description, fit = descriptionFit(d.description, d.descriptionWidth);
    if (!dl) add('desc', 'Snippet', 'Meta description', 'high', 'fail', 'The page has no meta description.', 'Write ' + dMin + '–' + dMax + ' characters: what the page offers, one benefit, and a call to action.');
    else if (d.descriptionCount > 1) add('desc', 'Snippet', 'Meta description', 'high', 'warn', 'The page has ' + d.descriptionCount + ' meta descriptions.', 'Keep one. Two SEO plugins, or a plugin plus the theme, often cause this.');
    else if (fit && fit !== 'good') add('desc', 'Snippet', 'Meta description', 'high', 'warn', fit === 'short' ? 'The description is short: ' + n(dl, 'character') + '.' : 'The description is too wide for Google: ' + dl + ' characters.', fit === 'short' ? 'Extend it with a benefit and a call to action. It should fill about two lines in Google.' : 'Shorten it a little so Google is less likely to cut it.');
    else if (fit) add('desc', 'Snippet', 'Meta description', 'high', 'pass', dl + ' characters. It should fit in Google.');
    else if (dl < dMin) add('desc', 'Snippet', 'Meta description', 'high', 'warn', 'The description is short: ' + n(dl, 'character') + '.', 'Extend it to ' + dMin + '–' + dMax + ' characters with a benefit and a call to action.');
    else if (dl > dMax) add('desc', 'Snippet', 'Meta description', 'high', 'warn', 'The description is long: ' + dl + ' characters.', 'Shorten it to ' + dMax + ' characters or fewer so Google is less likely to cut it.');
    else add('desc', 'Snippet', 'Meta description', 'high', 'pass', 'Good length: ' + dl + ' characters.');

    const canon = [...new Set(d.canonicals)], me = tidyUrl(d.url);
    if (!canon.length) add('canonical', 'Technical', 'Canonical', 'high', 'warn', 'No canonical tag was found.', 'Add a canonical tag with this page\'s own address. Most SEO plugins do this for you.');
    else if (canon.length > 1) add('canonical', 'Technical', 'Canonical', 'high', 'fail', 'There are ' + canon.length + ' different canonical tags.', 'Keep one canonical tag. Google may ignore all of them when they disagree.');
    else {
      const c = tidyUrl(canon[0]);
      // The exact address of this page, with its slash at the end.
      let own = me.base + me.query, from = {}, to = {};
      try { to = new URL(d.url); from = new URL(canon[0]); own = to.origin + to.pathname + me.query; } catch { /* keep the short form */ }
      if (c.base !== me.base && plain(canon[0]) === plain(d.url)) add('canonical', 'Technical', 'Canonical', 'high', 'warn', from.protocol !== to.protocol ? 'The canonical uses ' + from.protocol.slice(0, -1) + ', but this page uses ' + to.protocol.slice(0, -1) + ': ' + canon[0] : 'The canonical is the same page ' + (/^www\./.test(from.hostname) ? 'with' : 'without') + ' "www": ' + canon[0], 'Change the canonical to ' + own + '. SEO plugins often take it from the website address in the settings of the website.');
      else if (c.base !== me.base) add('canonical', 'Technical', 'Canonical', 'high', 'fail', 'The canonical points to another page: ' + canon[0], 'If this page should rank, change the canonical to ' + own + '. If the other page is the main version, leave it.');
      else if (c.query !== me.query) add('canonical', 'Technical', 'Canonical', 'high', 'warn', 'The canonical has different URL parameters: ' + canon[0], 'This is fine for filter, search or tracking addresses. If this exact page should rank, point the canonical to it.');
      else add('canonical', 'Technical', 'Canonical', 'high', 'pass', 'It points to this page.');
    }

    idx.other = !oldTags(d) && canon.length === 1 && plain(canon[0]) !== plain(d.url);

    const wc = d.wordCount;
    add('words', 'Content', 'Word count', 'medium', wc < LIMITS.wordsFail ? 'fail' : wc < LIMITS.wordsWarn ? 'warn' : 'pass', n(wc, 'word') + ' in the main content.',
      'Check that the page is not too thin. Add useful detail, such as answers, examples, steps or prices. This is a hint, not a Google ranking factor.');

    // Medium
    const internal = d.links.filter((l) => l.kind === 'internal'), inContent = internal.filter((l) => l.content).length;
    add('internal', 'Links', 'Internal links', 'medium', inContent ? 'pass' : 'fail', inContent ? n(internal.length, 'internal link') + ' on the page, ' + inContent + ' in the main content.' : internal.length ? n(internal.length, 'internal link') + ' on the page, but none in the main content.' : 'The page has no internal links.', 'Link to 2–3 related pages on your site from the text, using words that describe each page.');

    const needAlt = d.images.filter((i) => !i.decorative), noAlt = needAlt.filter((i) => i.alt === null);
    if (!d.images.length) add('alt', 'Images', 'Image alt text', 'medium', 'info', 'No images were found.');
    else { const emptyAlt = d.images.filter((i) => i.alt === '' && !i.decorative && !i.widget).length; add('alt', 'Images', 'Image alt text', 'medium', !noAlt.length ? 'pass' : noAlt.length > needAlt.length / 2 ? 'fail' : 'warn', noAlt.length ? noAlt.length + ' of ' + n(d.images.length, 'image') + ' have no alt text.' : (d.images.length === 1 ? 'The image has' : 'All ' + d.images.length + ' images have') + ' an alt attribute' + (emptyAlt ? ', but ' + emptyAlt + (emptyAlt === 1 ? ' is' : ' are') + ' empty. Empty is only right for decoration.' : '.'), 'Describe each image in a few words. Use alt="" only for decoration. The Images tab lists them.'); }

    const secure = /^https:/i.test(d.url);
    add('https', 'Technical', 'HTTPS', 'medium', secure ? 'pass' : 'fail', secure ? 'The page uses a secure connection.' : 'The page is not secure (HTTP).', 'Turn on an SSL certificate with your host and redirect HTTP to HTTPS.');
    const mobile = /width\s*=/i.test(d.viewport);
    add('viewport', 'Technical', 'Mobile viewport', 'medium', mobile ? 'pass' : 'fail', mobile ? 'The mobile viewport tag is set.' : 'The mobile viewport tag is missing.', 'Add <meta name="viewport" content="width=device-width, initial-scale=1"> to the head.');

    if (!d.raw) add('js', 'Technical', 'Content without JavaScript', 'medium', 'info', 'Rankuva could not read the original HTML of this page.');
    else {
      // Reviews and feeds from other services always need JavaScript, so they do not count here.
      const own = d.ownWords === undefined ? wc : d.ownWords, late = own >= 100 && d.raw.words < own * 0.5;
      add('js', 'Technical', 'Content without JavaScript', 'medium', late ? 'warn' : 'pass', late ? 'Only about ' + d.raw.words + ' of ' + own + ' words are in the original HTML.' : 'The main text is in the original HTML.', 'Ask your developer for server-side rendering, so search engines see the text without running JavaScript.');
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

    const s = d.schema, gaps = schemaReport(s.items, d.url).filter((x) => x.missing.length);
    if (s.errors.length) add('schema', 'Technical', 'Schema', 'low', 'fail', n(s.errors.length, 'schema block') + ' has a code error.', 'Correct the code and test it with the Rich Results Test. Search engines skip schema they cannot read.');
    else if (gaps.length) add('schema', 'Technical', 'Schema', 'low', 'warn', gaps.slice(0, 3).map((x) => x.rule + ' has no ' + x.missing.join(' and no ')).join('. ') + '.', 'Add the missing required fields, so Google can use this schema. The Schema tab lists them.');
    else if (s.types.length) add('schema', 'Technical', 'Schema', 'low', 'pass', (schemaReport(s.items, d.url).some((x) => x.rule) ? 'No required fields are missing. ' : '') + 'Found: ' + s.types.slice(0, 30).join(', ') + (s.types.length > 30 ? ' and ' + (s.types.length - 30) + ' more' : '') + '.');
    else add('schema', 'Technical', 'Schema', 'low', 'info', 'No schema was found. It is optional, but it can help you get rich results.');

    const miss = ['title', 'description', 'image'].filter((k) => !d.social['og:' + k]);
    add('social', 'Technical', 'Social sharing tags', 'low', miss.length ? 'warn' : 'pass', miss.length ? 'Missing Open Graph: ' + miss.join(', ') + '.' : 'Title, description and image are set.', 'Add the missing Open Graph tags so shared links look good. Most SEO plugins have a Social tab.');

    const big = d.images.filter((i) => i.big).length;
    const waiting = d.images.filter((i) => i.waiting).length;
    if (d.images.length) add('big', 'Images', 'Oversized images', 'low', big ? 'warn' : waiting ? 'info' : 'pass', (big ? n(big, 'image') + ' at least 3 times wider than shown.' + (waiting ? ' ' : '') : waiting ? '' : 'No image is 3 times wider than shown.') + (waiting ? n(waiting, 'image') + ' had not loaded, so the size was not checked. ' + SCROLL : ''), 'Resize the images to about twice the width they appear, so they stay sharp on phones, then compress them or use WebP.');

    const bare = d.images.filter((i) => i.noSize).length;
    if (d.images.length) add('size', 'Images', 'Image width and height', 'low', bare ? 'warn' : 'pass', bare ? n(bare, 'image') + (bare === 1 ? ' has' : ' have') + ' no width and height.' : 'Every image has a set size.', 'Add width and height to each image tag, so the page does not jump while it loads. The Images tab lists them.');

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

    // Local business. These checks only run when the page looks like it belongs to one.
    const local = localReport(d, place);
    if (local && local.isLocal && !oldTags(d)) {
      const L = d.local;
      add('local-schema', 'Local', 'Local business schema', 'low', L.business ? 'pass' : L.article ? 'info' : 'warn', L.business ? 'Found: ' + (L.type || 'LocalBusiness') + '.' : 'No LocalBusiness schema was found.' + (L.article ? ' It matters more on the homepage and service pages.' : ''), 'Add LocalBusiness schema, or a closer type such as GeneralContractor, with the name, address and phone.');
      add('local-phone', 'Local', 'Clickable phone number', 'low', L.phone.links.length ? 'pass' : 'warn', L.phone.links.length ? 'People can tap the phone number to call.' : local.phones.length ? 'The phone number is on the page, but people cannot tap it.' : 'No phone number was found on the page.', 'Link the phone number with a tel: address, so mobile visitors can call with one tap.');
      if (local.agree !== null) add('local-match', 'Local', 'Same phone everywhere', 'medium', local.agree ? 'pass' : 'warn', local.agree ? 'The phone number on the page and in the schema is the same.' : 'The schema has ' + L.phone.schema + ', but the page shows ' + local.phones[0] + '.', 'Use the same number in both places. If you use a call tracking number on purpose, you can ignore this.');
      if (local.spots.length) {
        const no = local.spots.filter((x) => !x.found).map((x) => x.name === 'Title' || x.name === 'Description' ? x.name.toLowerCase() : x.name);
        const main = local.spots.some((x) => x.name !== 'Description' && !x.found);
        const text = no.length ? 'The location is missing in the ' + list(no) + '.' : 'The location is in the title, H1 and description.';
        // An article does not have to name the location of the business.
        if (L.article && no.length) add('local-place', 'Local', 'Location in title and H1', 'low', 'info', text + ' This page is an article, so that can be fine.');
        else if (no.length && !local.typed && servesCountries(L.area)) add('local-place', 'Local', 'Location in title and H1', 'low', 'info', text + ' The schema says that the business serves ' + list(L.area.slice(0, 4)) + ', so that can be fine.');
        else add('local-place', 'Local', 'Location in title and H1', 'low', main ? 'warn' : 'pass', text, 'If this page should rank in ' + local.places[0] + ', name the place in the ' + list(no) + '.');
      }
    }

    // Keyword
    const kw = (keyword || '').trim();
    if (norm(kw)) {
      const place = (id, name, level, text, fix) => {
        const m = matchKeyword(text, kw);
        add('kw-' + id, 'Keyword', 'Keyword in ' + name, level, m === 'exact' || m === 'place' ? 'pass' : m === 'partial' || m === 'plural' ? 'warn' : 'fail',
          m === 'exact' ? 'The exact keyword is there.' : m === 'place' ? placeText(placeForm(text, kw)) : m === 'plural' ? pluralText(pluralForm(text, kw)) : m === 'partial' ? 'The main words are there, but not as the exact phrase.' : 'The keyword is not there.', fix);
      };
      place('title', 'title', 'high', d.title, 'Put "' + kw + '" in the title, near the start, in a natural way.');
      // Look at each H1 alone, so words from different headings do not count together.
      if (!h1Text.length) add('kw-h1', 'Keyword', 'Keyword in H1', 'high', 'info', 'Add an H1 first, then use the keyword in it.');
      const rank = ['exact', 'place', 'plural', 'partial', 'none'];
      if (h1Text.length) place('h1', 'H1', 'high', h1Text.map((h) => h.text).sort((a, b) => rank.indexOf(matchKeyword(a, kw)) - rank.indexOf(matchKeyword(b, kw)))[0] || '', 'Use "' + kw + '" in the H1 in a natural way.');
      if (!d.description) add('kw-desc', 'Keyword', 'Keyword in description', 'medium', 'info', 'Add a meta description first, then use the keyword in it.');
      else place('desc', 'description', 'medium', d.description, 'Mention "' + kw + '" once in the meta description.');
      place('intro', 'first 50 words', 'medium', d.intro, 'Mention "' + kw + '" in the opening paragraph.');
      const h2 = d.headings.filter((h) => h.level === 2).map((h) => matchKeyword(h.text, kw));
      const h2Place = d.headings.filter((h) => h.level === 2).map((h) => placeForm(h.text, kw)).find(Boolean);
      const h2Plural = d.headings.filter((h) => h.level === 2).map((h) => pluralForm(h.text, kw)).find(Boolean);
      const h2Status = h2.includes('exact') || h2Place ? 'pass' : h2Plural || h2.includes('partial') ? 'warn' : 'fail';
      add('kw-h2', 'Keyword', 'Keyword in an H2', 'medium', h2Status, h2.includes('exact') ? 'At least one H2 has the exact keyword.' : h2Place ? placeText(h2Place) : h2Plural ? pluralText(h2Plural) : h2Status === 'warn' ? 'An H2 has the main words, but not as the exact phrase.' : 'No H2 has the keyword.', 'Use "' + kw + '" in one H2 where it reads naturally.');
      let path = new URL(d.url).pathname;
      try { path = decodeURIComponent(path); } catch { /* keep the encoded path */ }
      if (path === '/') add('kw-url', 'Keyword', 'Keyword in URL', 'low', 'info', 'This is the homepage, so the URL has no keyword.');
      else {
        const inUrl = matchKeyword(path, kw) !== 'none';
        add('kw-url', 'Keyword', 'Keyword in URL', 'low', inUrl ? 'pass' : 'info', inUrl ? 'The keyword is in the page address.' : 'The keyword is not in the page address. Do not change a live address only for this.');
      }
      const altHit = d.images.some((i) => /exact|place/.test(matchKeyword(i.alt || '', kw)));
      if (d.images.length) add('kw-alt', 'Keyword', 'Keyword in alt text', 'low', altHit ? 'pass' : 'info', altHit ? 'At least one image alt text has the keyword.' : 'No image alt text has the keyword. Use it only if it describes the image.');
      const exact = countKeyword(d.text, kw), count = exact + placeForms(kw).reduce((sum, f) => sum + countKeyword(d.text, f.phrase), 0), size = norm(kw).split(' ').length, share = wc ? count * size / wc * 100 : 0;
      const heavy = count >= 8 && share > 4;
      const near = count ? 0 : pluralForms(d.text, kw).length;
      add('kw-count', 'Keyword', 'Keyword use', 'medium', !count || heavy ? 'warn' : 'pass', 'Used ' + n(count, 'time') + ' in the main content' + (heavy ? ', which looks like too much.' : '.') + (count > exact ? exact ? ' ' + (count - exact) + ' of them with the other form of the place name.' : ' Always with the other form of the place name.' : '') + (near ? ' The singular or plural form is there ' + n(near, 'time') + '.' : ''), heavy ? 'Replace some of them with other words that mean the same.' : 'Use "' + kw + '" a few times where it fits naturally.');
    }

    const stale = oldTags(d);
    if (stale) out.filter((c) => ['desc', 'canonical', 'schema', 'social', 'hreflang', 'kw-desc'].includes(c.id)).forEach((c) => Object.assign(c, { status: 'info', found: 'Not checked, because the site changed pages without reloading. ' + RELOAD, fix: '' }));

    const scored = out.filter((c) => c.status in VALUE);
    let score = Math.round(scored.reduce((a, c) => a + c.weight * VALUE[c.status], 0) / scored.reduce((a, c) => a + c.weight, 0) * 100);
    if (!idx.ok) score = Math.min(score, 30);
    const lost = (c) => c.weight * (1 - VALUE[c.status]);
    const fixes = scored.filter((c) => c.status !== 'pass').sort((a, b) => lost(b) - lost(a) || b.weight - a.weight);
    // Without a real problem or a high priority warning, there is nothing to fix first.
    const serious = (c) => c.level === 'critical' || c.level === 'high' || (c.level === 'medium' && c.status === 'fail');
    const top = fixes.slice(0, 5), more = fixes.slice(5);
    const topTitle = !top.length ? 'Nothing to fix' : top.some(serious) ? 'Fix these first' : 'Small improvements';
    return { score, checks: out, top, more, topTitle, index: idx, local, stale };
  }

  const api = { LIMITS, WEAK, norm, countKeyword, placeForm, placeText, pluralForm, pluralText, descriptionFit, topPhrases, toCsv, matchKeyword, robotsAllows, headerNoindex, googleCheckUrl, linkIssue, linkHelp, SCROLL, RELOAD, allPassed, goodWidth, shareImage, schemaValue, shortUrl, schemaReport, findPlace, localReport, speedStatus, runChecks };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.RankuvaChecks = api;
})(typeof self !== 'undefined' ? self : this);
