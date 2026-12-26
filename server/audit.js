import * as cheerio from 'cheerio';
import dns from 'node:dns/promises';
import net from 'node:net';

export function normalizeUrl(input) {
  if (!input || typeof input !== 'string') throw new Error('Enter a website address.');
  const trimmed = input.trim();
  const withProtocol = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  let url;
  try { url = new URL(withProtocol); } catch { throw new Error('That website address is not valid.'); }
  if (!['http:', 'https:'].includes(url.protocol)) throw new Error('Only http and https websites can be audited.');
  if (trimmed.length > 2048) throw new Error('That website address is too long.');
  if (url.port && !['80', '443'].includes(url.port)) throw new Error('Only standard website ports can be audited.');
  if (!url.hostname.includes('.') && !net.isIP(url.hostname)) throw new Error('Enter a full website address, for example yourbusiness.com.');
  url.username = ''; url.password = ''; url.hash = '';
  return url;
}

export function isPrivateIp(ip) {
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split('.').map(Number);
    return a === 10 || a === 127 || a === 0 || (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) || (a === 169 && b === 254) || a >= 224;
  }
  if (net.isIPv6(ip)) {
    const v = ip.toLowerCase();
    return v === '::1' || v.startsWith('fc') || v.startsWith('fd') || v.startsWith('fe80') || v === '::';
  }
  return true;
}

export async function assertPublicUrl(url) {
  const host = url.hostname.toLowerCase();
  if (host === 'localhost' || host.endsWith('.local') || host.endsWith('.internal')) {
    throw new Error('Private or local addresses cannot be audited.');
  }
  if (net.isIP(host)) {
    if (isPrivateIp(host)) throw new Error('Private or local addresses cannot be audited.');
    return;
  }
  let records;
  try { records = await dns.lookup(host, { all: true }); }
  catch { throw new Error('We could not find that website. Check the address and try again.'); }
  if (!records.length || records.some(r => isPrivateIp(r.address))) {
    throw new Error('Private or local addresses cannot be audited.');
  }
}

const check = (id, category, label, status, max, evidence, fix) => ({
  id, category, label, status, max,
  points: status === 'pass' ? max : status === 'warn' ? Math.round(max / 2) : 0,
  evidence, fix,
  priority: status === 'fail' ? 'High' : status === 'warn' ? 'Medium' : 'Done'
});

export function analyzeHtml(html, pageUrl, resources = {}, meta = {}) {
  const $ = cheerio.load(html || '');
  const url = new URL(pageUrl);
  const title = $('title').first().text().trim();
  const description = $('meta[name="description"]').attr('content')?.trim() || '';
  const canonical = $('link[rel="canonical"]').attr('href')?.trim() || '';
  const robotsMeta = $('meta[name="robots"]').attr('content')?.toLowerCase() || '';
  const h1 = $('h1').map((_, el) => $(el).text().trim()).get().filter(Boolean);
  const headings = $('h2, h3').length;
  const bodyText = $('body').text().replace(/\s+/g, ' ').trim();
  const wordCount = bodyText ? bodyText.split(' ').length : 0;
  const images = $('img');
  const imagesWithAlt = images.filter((_, el) => ($(el).attr('alt') || '').trim().length > 0).length;
  const links = $('a[href]');
  const internalLinks = links.filter((_, el) => {
    try { return new URL($(el).attr('href'), url).hostname === url.hostname; } catch { return false; }
  }).length;
  const ogTitle = $('meta[property="og:title"]').attr('content')?.trim() || '';
  const ogDescription = $('meta[property="og:description"]').attr('content')?.trim() || '';
  const ogImage = $('meta[property="og:image"]').attr('content')?.trim() || '';
  const schemaBlocks = $('script[type="application/ld+json"]').map((_, el) => $(el).text()).get();
  let schemaTypes = [];
  let schemaValid = schemaBlocks.length > 0;
  for (const block of schemaBlocks) {
    try {
      const parsed = JSON.parse(block);
      const items = Array.isArray(parsed) ? parsed : (parsed['@graph'] || [parsed]);
      for (const item of items) if (item?.['@type']) schemaTypes.push(...[].concat(item['@type']));
    } catch { schemaValid = false; }
  }
  const faqSignals = /frequently asked|faq|common questions/i.test(bodyText) || schemaTypes.includes('FAQPage');
  const contactSignals = /contact|book a|get in touch|request a quote|schedule/i.test(bodyText);
  const aboutSignals = /about us|who we are|our story|founded|based in/i.test(bodyText);
  const robots = resources.robots || {};
  const sitemap = resources.sitemap || {};
  const llms = resources.llms || {};
  const robotsBlocksAll = /user-agent:\s*\*[\s\S]*?disallow:\s*\/\s*($|\n)/i.test(robots.text || '');
  const aiCrawlerMention = /gptbot|claudebot|perplexitybot|google-extended|ccbot/i.test(robots.text || '');

  const checks = [
    check('https', 'Technical', 'Secure HTTPS connection', url.protocol === 'https:' ? 'pass' : 'fail', 6,
      url.protocol === 'https:' ? 'The page loads over HTTPS.' : 'The page does not use HTTPS.',
      'Serve the whole site over HTTPS and redirect http to https.'),
    check('status', 'Technical', 'Page loads successfully', meta.status && meta.status < 400 ? 'pass' : 'fail', 6,
      `The homepage returned HTTP ${meta.status || 'unknown'}.`,
      'Fix the homepage response so it returns HTTP 200.'),
    check('speed', 'Technical', 'Homepage response time', meta.responseMs == null ? 'warn' : meta.responseMs < 1500 ? 'pass' : meta.responseMs < 3500 ? 'warn' : 'fail', 6,
      meta.responseMs == null ? 'Response time was not measured.' : `The server responded in ${meta.responseMs}ms.`,
      'Reduce server response time, compress assets and cache static files.'),
    check('indexable', 'Discoverability', 'Page allows indexing', /noindex/.test(robotsMeta) || robotsBlocksAll ? 'fail' : 'pass', 10,
      /noindex/.test(robotsMeta) ? 'A noindex robots meta tag is present.' : robotsBlocksAll ? 'robots.txt appears to block all crawlers.' : 'No noindex or full-site block was found.',
      'Remove noindex and any full-site Disallow rule from important pages.'),
    check('robots', 'Discoverability', 'robots.txt is available', robots.ok ? 'pass' : 'warn', 6,
      robots.ok ? 'robots.txt was found.' : 'No readable robots.txt was found.',
      'Publish a robots.txt that allows important pages and points to the sitemap.'),
    check('sitemap', 'Discoverability', 'XML sitemap is available', sitemap.ok && /<urlset|<sitemapindex/i.test(sitemap.text || '') ? 'pass' : sitemap.ok ? 'warn' : 'fail', 8,
      sitemap.ok ? 'A sitemap file was found.' : 'No sitemap was found at /sitemap.xml.',
      'Generate an XML sitemap, keep it updated and reference it in robots.txt.'),
    check('canonical', 'Discoverability', 'Canonical URL is declared', canonical ? 'pass' : 'warn', 5,
      canonical ? `Canonical: ${canonical}` : 'No canonical link was found.',
      'Add a self-referencing canonical URL to each important page.'),
    check('title', 'Content clarity', 'Clear page title', title.length >= 20 && title.length <= 65 ? 'pass' : title ? 'warn' : 'fail', 8,
      title ? `"${title}" (${title.length} characters)` : 'No page title was found.',
      'Write a specific 20 to 65 character title naming the offer and audience.'),
    check('description', 'Content clarity', 'Meta description', description.length >= 70 && description.length <= 170 ? 'pass' : description ? 'warn' : 'fail', 7,
      description ? `${description.length} characters` : 'No meta description was found.',
      'Add a 70 to 170 character description that states the problem, offer and outcome.'),
    check('h1', 'Content clarity', 'One clear main heading', h1.length === 1 ? 'pass' : h1.length > 1 ? 'warn' : 'fail', 8,
      h1.length ? `${h1.length} H1 heading(s): ${h1.slice(0, 2).join(' | ')}` : 'No H1 heading was found.',
      'Use one H1 that clearly states what the business does and for whom.'),
    check('structure', 'Content clarity', 'Supporting heading structure', headings >= 3 ? 'pass' : headings > 0 ? 'warn' : 'fail', 5,
      `${headings} H2/H3 heading(s) found.`,
      'Break the page into labelled sections with descriptive H2 and H3 headings.'),
    check('depth', 'Content clarity', 'Enough explanatory content', wordCount >= 400 ? 'pass' : wordCount >= 180 ? 'warn' : 'fail', 7,
      `About ${wordCount} words of visible text were found.`,
      'Explain the offer, audience, process, proof and next step in plain language.'),
    check('schema', 'Structured data', 'Structured data (schema.org)', schemaValid && schemaTypes.length ? 'pass' : schemaBlocks.length ? 'warn' : 'fail', 10,
      schemaTypes.length ? `Schema types found: ${[...new Set(schemaTypes)].join(', ')}` : 'No valid JSON-LD schema was found.',
      'Add Organization or LocalBusiness schema, plus Service, Product or FAQ schema where true.'),
    check('social', 'Structured data', 'Social sharing metadata', ogTitle && ogDescription && ogImage ? 'pass' : (ogTitle || ogDescription || ogImage) ? 'warn' : 'fail', 5,
      `Open Graph title ${ogTitle ? 'present' : 'missing'}, description ${ogDescription ? 'present' : 'missing'}, image ${ogImage ? 'present' : 'missing'}.`,
      'Add Open Graph title, description and a 1200x630 sharing image.'),
    check('alt', 'Content clarity', 'Image alt text', images.length === 0 ? 'warn' : imagesWithAlt / images.length >= 0.8 ? 'pass' : imagesWithAlt > 0 ? 'warn' : 'fail', 4,
      images.length ? `${imagesWithAlt} of ${images.length} images have alt text.` : 'No images were found on the homepage.',
      'Give meaningful images descriptive alt text and leave decorative images empty.'),
    check('internal-links', 'Discoverability', 'Internal linking', internalLinks >= 5 ? 'pass' : internalLinks > 0 ? 'warn' : 'fail', 5,
      `${internalLinks} internal link(s) found.`,
      'Link the homepage to services, about, contact and key resources with descriptive anchor text.'),
    check('llms', 'AI readiness', 'llms.txt guidance for AI tools', llms.ok && (llms.text || '').trim().length > 40 ? 'pass' : 'warn', 6,
      llms.ok ? 'An llms.txt file was found.' : 'No llms.txt file was found.',
      'Publish llms.txt summarising the business, key pages and preferred citation details.'),
    check('ai-crawlers', 'AI readiness', 'AI crawler rules are explicit', aiCrawlerMention ? 'pass' : 'warn', 4,
      aiCrawlerMention ? 'robots.txt names at least one AI crawler.' : 'robots.txt does not mention AI crawlers.',
      'Decide and state rules for GPTBot, ClaudeBot, PerplexityBot and Google-Extended in robots.txt.'),
    check('faq', 'AI readiness', 'Answer-ready content', faqSignals ? 'pass' : 'warn', 6,
      faqSignals ? 'FAQ or question-led content was detected.' : 'No FAQ or question-led section was detected.',
      'Answer the questions buyers actually ask, in short direct paragraphs, and mark up true FAQs.'),
    check('entity', 'AI readiness', 'Clear business identity', aboutSignals && contactSignals ? 'pass' : (aboutSignals || contactSignals) ? 'warn' : 'fail', 7,
      `About/identity signals ${aboutSignals ? 'found' : 'missing'}; contact/next-step signals ${contactSignals ? 'found' : 'missing'}.`,
      'State who the business is, where it operates, who it serves and how to contact it.'),
  ];

  const max = checks.reduce((sum, c) => sum + c.max, 0);
  const points = checks.reduce((sum, c) => sum + c.points, 0);
  const score = Math.round((points / max) * 100);
  const categories = [...new Set(checks.map(c => c.category))].map(name => {
    const items = checks.filter(c => c.category === name);
    const catMax = items.reduce((s, c) => s + c.max, 0);
    const catPoints = items.reduce((s, c) => s + c.points, 0);
    return { name, score: Math.round((catPoints / catMax) * 100), passed: items.filter(c => c.status === 'pass').length, total: items.length };
  });
  const grade = score >= 85 ? 'Strong' : score >= 70 ? 'Good' : score >= 50 ? 'Needs work' : 'At risk';
  return {
    score, grade, categories, checks,
    summary: {
      title, description, h1: h1[0] || '', wordCount,
      schemaTypes: [...new Set(schemaTypes)],
      passed: checks.filter(c => c.status === 'pass').length,
      warnings: checks.filter(c => c.status === 'warn').length,
      failed: checks.filter(c => c.status === 'fail').length,
      totalChecks: checks.length
    },
    priorityFixes: checks.filter(c => c.status !== 'pass')
      .sort((a, b) => (b.max - b.points) - (a.max - a.points)).slice(0, 5)
  };
}

async function fetchText(inputUrl, timeoutMs = 12000) {
  let current = new URL(inputUrl);
  const started = Date.now();
  for (let hop = 0; hop <= 5; hop++) {
    await assertPublicUrl(current);
    if (current.port && !['80', '443'].includes(current.port)) throw new Error('Only standard website ports can be audited.');
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(current, {
        signal: controller.signal, redirect: 'manual',
        headers: { 'user-agent': 'AI-Visibility-Auditor/1.0 (+portfolio project)', accept: 'text/html,application/xhtml+xml,text/plain,application/xml;q=0.9,*/*;q=0.8' }
      });
      if ([301, 302, 303, 307, 308].includes(res.status)) {
        const location = res.headers.get('location');
        if (!location || hop === 5) throw new Error('That website redirected too many times.');
        current = new URL(location, current);
        current.username = ''; current.password = '';
        continue;
      }
      const reader = res.body?.getReader();
      let text = '';
      if (reader) {
        const decoder = new TextDecoder();
        let size = 0;
        while (size < 2_000_000) {
          const { done, value } = await reader.read();
          if (done) break;
          size += value.byteLength;
          text += decoder.decode(value, { stream: true });
        }
        await reader.cancel().catch(() => {});
      } else {
        text = (await res.text()).slice(0, 2_000_000);
      }
      return { ok: res.ok, status: res.status, text: text.slice(0, 2_000_000), finalUrl: current.toString(), responseMs: Date.now() - started };
    } finally { clearTimeout(timer); }
  }
  throw new Error('That website redirected too many times.');
}

export async function auditWebsite(input) {
  const url = normalizeUrl(input);
  await assertPublicUrl(url);
  let page;
  try { page = await fetchText(url.toString()); }
  catch (err) {
    if (err.name === 'AbortError') throw new Error('That website took too long to respond. Try again.');
    throw new Error('We could not load that website. Check the address and try again.');
  }
  const finalUrl = new URL(page.finalUrl || url.toString());
  await assertPublicUrl(finalUrl);
  const origin = finalUrl.origin;
  const [robots, sitemap, llms] = await Promise.all([
    fetchText(`${origin}/robots.txt`, 6000).catch(() => ({ ok: false, status: 0, text: '' })),
    fetchText(`${origin}/sitemap.xml`, 6000).catch(() => ({ ok: false, status: 0, text: '' })),
    fetchText(`${origin}/llms.txt`, 6000).catch(() => ({ ok: false, status: 0, text: '' }))
  ]);
  const result = analyzeHtml(page.text, finalUrl.toString(), { robots, sitemap, llms },
    { status: page.status, responseMs: page.responseMs });
  return {
    url: url.toString(), finalUrl: finalUrl.toString(), hostname: finalUrl.hostname,
    auditedAt: new Date().toISOString(), responseMs: page.responseMs, ...result
  };
}
