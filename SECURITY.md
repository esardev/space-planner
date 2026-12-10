# Security

## What this app touches

space-planner is a static site. It has no backend, no accounts, no cookies and no API keys, and it makes no network
requests after the page has loaded. Your plan lives in `localStorage` and in the URL fragment (`#p1.…`), which
browsers never send to a server. Imported `.glb` models are parsed in the page and kept only in memory for the tab.

## Reporting a problem

If you find a security issue (for example a plan file or share link that makes the page run script, or a dependency
vulnerability that affects the build), email **stanisic.dev@gmail.com** with steps to reproduce. Please do not open a
public issue for it first. I will answer within a few days and credit you in the changelog if you want.

## Practices

- Plan files and share links are untrusted input. `fromDocument()` validates every field, caps list sizes and string
  lengths, drops openings that no longer fit and refuses anything else with a readable error — it never half-loads.
- Share links are decompressed with a 1 MB ceiling, so a crafted link cannot exhaust memory.
- Every user string that reaches the DOM (plan name, labels, file names) goes through an escaping helper.
- `npm audit` and a private-data scan (`npm run check:private`) run in CI; releases build from the lockfile with `npm ci`.
