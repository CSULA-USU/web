# Security and privacy findings stay private

Treat this repository and its tracked files as public. Permission to investigate,
audit, fix, or document work does not authorize publishing sensitive findings.

- Report security and privacy findings candidly in the conversation. Do not put
  vulnerability reports, exposure timelines, attack instructions, internal control
  gaps, sensitive configuration details, or assessments of legal/compliance
  exposure into tracked Markdown, generated reports, code comments, commit
  messages, PR descriptions, issues, or other public-facing output.
- This applies to security reviews, cookie/privacy audits, incident response, and
  ordinary implementation work. Removing credentials alone does not make a
  report suitable for publication. Fixing an issue does not authorize publishing
  its history or remaining weaknesses.
- Do not create a separate audit or incident file unless the user requests one
  and specifies a private destination. If using a local file, verify that it is
  untracked and ignored before writing it. A `docs/` path, a filename containing
  "private", or an intention not to commit is not a privacy boundary.
- Before adding a public summary, show the exact sanitized text in the
  conversation and obtain explicit approval to publish that text. Keep approved
  summaries limited to the intended behavior, protections, and relevant
  verification. Keep necessary implementation comments and regression tests
  focused on behavior, without adding incident narratives or operational attack
  recipes.
- Before staging or committing, review the complete proposed diff, including
  generated files and documentation, for sensitive disclosures. Flag existing
  sensitive material privately; do not copy it into another repository report.
- Keep private findings accurate and complete. Do not replace sensitive facts
  with misleading assurances or claim security, privacy, or compliance has been
  verified beyond the evidence.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
