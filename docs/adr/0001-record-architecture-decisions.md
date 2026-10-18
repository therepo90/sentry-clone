# 0001. Record architecture decisions

- Status: Accepted
- Date: 2026-10-18
- Commit: this commit

## Context
We start sentry-clone from scratch and want the reasons behind decisions to survive the vibe-coding pace.

## Decision
Every commit adds an ADR in `docs/adr/NNNN-kebab-title.md` based on `template.md` and listed in `README.md`.
The project starts as a single `src/index.ts` with the same TypeScript/Node 26/tsx setup as scrap-anything.

## Consequences
Small overhead per commit; a readable history of why things are the way they are.
