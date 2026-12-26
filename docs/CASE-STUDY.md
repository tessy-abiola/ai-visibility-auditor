# Case Study: AI Visibility Auditor

## Problem
Businesses cannot tell whether search engines and AI answer tools can find,
understand and cite their website. Existing SEO tools are built for specialists
and bury the answer in jargon.

## Approach
A full-stack product that fetches a homepage plus robots.txt, sitemap.xml and
llms.txt on the backend, runs 20 weighted checks across discoverability,
content clarity, structured data, AI readiness and technical health, and
returns a scored report with evidence and priority fixes in plain English.

## Key decisions
- Scoring is weighted by business impact: indexing and structured data count
  more than cosmetic metadata.
- Every check shows its evidence, so the score can be trusted and challenged.
- Private and local addresses are blocked to prevent server-side request
  forgery through the audit endpoint.
- Demo account and saved history prove authenticated product behaviour without
  collecting real user data.
- Concept product, honestly labelled. No invented clients or results.

## Proof from first live runs (2026-12-26)
- edvaron.netlify.app scored 54/100: strong structured data, missing sitemap,
  JavaScript-rendered content leaving little crawlable text and no static H1.
- testimony-abiola.netlify.app scored 37/100: generic title, no meta
  description, no schema and almost no crawlable text.
- example.com scored 37/100 as a control case.

## Stack
React, Vite, Node.js, Express, Cheerio, SQLite, Node test runner.
