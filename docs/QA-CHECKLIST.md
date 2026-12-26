# QA and Accessibility Checklist
Checked 2026-12-26.

## Functional checks
- [x] Unit tests pass (5 of 5): URL handling, private IP blocking, scoring,
      noindex handling, credentials and unusual-port rejection.
- [x] Production build passes.
- [x] Health endpoint, demo login, wrong-password rejection.
- [x] Live audit returns score, 20 checks, categories and priority fixes.
- [x] Saved history and shareable report retrieval.
- [x] Unknown API route, bad report id and invalid JSON return clean errors.
- [x] Private addresses and non-standard ports are blocked.
- [x] Redirects are followed manually and every hop is revalidated against
      private-address rules; response bodies are size-limited while streaming.
- [x] Audit and login endpoints are rate limited; security headers are set.

## Accessibility checks (WCAG 2.2 AA target)
- [x] Page language declared; semantic header, main and footer landmarks.
- [x] Skip-to-main-content link for keyboard users.
- [x] Visible focus outline on every interactive element, including the hero.
- [x] Form input has a label, hint text, correct input mode and autocomplete.
- [x] Loading state is announced with a status role; errors use an alert role.
- [x] Filter buttons expose pressed state; category bars expose progressbar
      values; the score ring has a text label.
- [x] Status is never shown by colour alone: Pass, Warning and Fail are text.
- [x] Touch targets are at least 44px tall.
- [x] Text contrast checked: body and muted text above 5.4:1, white button
      text on the darkened coral above 5:1, badges above 4.6:1, hero text
      above 6.6:1.
- [x] Animation respects prefers-reduced-motion, including the counting score.
- [x] Heading order is sequential; images have alt text; external links say
      they open in a new tab.
- [x] Layout collapses to one column on small screens; text remains readable
      at 200% zoom because sizes use relative, wrapping layouts.

## Known limits, stated honestly
- The audit reads static HTML. JavaScript-rendered content is reported as
  missing, which is itself a useful finding, but it is not a full browser crawl.
- DNS rebinding cannot be fully excluded without pinning resolved IPs at the
  socket layer; private IPs, local names, credentials, unusual ports and
  redirect hops are all blocked or revalidated.
- The demo account is public by design for portfolio demonstration. Production
  use needs real accounts, a set AUTH_SECRET and persistent database hosting.
