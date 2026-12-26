import test from 'node:test';
import assert from 'node:assert/strict';
import { analyzeHtml, isPrivateIp, normalizeUrl } from '../server/audit.js';

const strongHtml = `<!doctype html><html><head>
<title>Edvaron Digital Services for Growing Businesses</title>
<meta name="description" content="Edvaron helps growing businesses turn enquiries into booked calls with websites, booking systems and AI visibility work.">
<link rel="canonical" href="https://example.com/">
<meta property="og:title" content="Edvaron"><meta property="og:description" content="Digital services">
<meta property="og:image" content="https://example.com/share.png">
<script type="application/ld+json">{"@context":"https://schema.org","@type":"Organization","name":"Edvaron"}</script>
</head><body><h1>Websites and systems that turn enquiries into booked calls</h1>
<h2>What we do</h2><h2>How it works</h2><h3>Frequently asked questions</h3>
<p>${'About us. Based in Ibadan, we help service businesses explain their offer clearly, answer common questions, and book a consultation with confidence. '.repeat(12)}</p>
<img src="/a.png" alt="Team reviewing a website dashboard">
${'<a href="/services">Services</a>'.repeat(6)}
<p>Contact us to schedule a call.</p></body></html>`;

test('normalizeUrl adds https and rejects bad input', () => {
  assert.equal(normalizeUrl('example.com').toString(), 'https://example.com/');
  assert.throws(() => normalizeUrl(''), /Enter a website/);
});

test('private IP addresses are blocked', () => {
  assert.equal(isPrivateIp('127.0.0.1'), true);
  assert.equal(isPrivateIp('192.168.1.4'), true);
  assert.equal(isPrivateIp('8.8.8.8'), false);
});

test('a strong page scores higher than an empty page', () => {
  const resources = {
    robots: { ok: true, text: 'User-agent: *\nAllow: /\nUser-agent: GPTBot\nAllow: /\nSitemap: https://example.com/sitemap.xml' },
    sitemap: { ok: true, text: '<urlset></urlset>' },
    llms: { ok: true, text: '# Example\n> A clear summary of the business and its key pages for AI tools.' }
  };
  const strong = analyzeHtml(strongHtml, 'https://example.com/', resources, { status: 200, responseMs: 400 });
  const weak = analyzeHtml('<html><body><p>Hello</p></body></html>', 'https://example.com/', {}, { status: 200, responseMs: 4000 });
  assert.ok(strong.score >= 85, `expected strong score, got ${strong.score}`);
  assert.ok(weak.score < 40, `expected weak score, got ${weak.score}`);
  assert.equal(strong.summary.schemaTypes[0], 'Organization');
  assert.ok(weak.priorityFixes.length > 0);
});

test('noindex is treated as a high priority failure', () => {
  const result = analyzeHtml('<html><head><meta name="robots" content="noindex"></head><body><h1>Hi</h1></body></html>',
    'https://example.com/', {}, { status: 200, responseMs: 300 });
  const indexable = result.checks.find(c => c.id === 'indexable');
  assert.equal(indexable.status, 'fail');
  assert.equal(indexable.priority, 'High');
});

test('credentials, unusual ports and bare hostnames are rejected or cleaned', () => {
  assert.equal(normalizeUrl('https://user:pass@example.com/path').toString(), 'https://example.com/path');
  assert.throws(() => normalizeUrl('https://example.com:8080'), /standard website ports/);
  assert.throws(() => normalizeUrl('localhost'), /full website address/);
});
