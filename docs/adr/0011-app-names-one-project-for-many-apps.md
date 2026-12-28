# 0011. Applications name themselves; many can share a project; bulk actions

- Status: Accepted
- Date: 2026-12-28
- Commit: this commit

## Context
Every application had a project and a DSN of its own. For a family of small services that means many DSNs to keep, and no single list of
what is broken. With one shared DSN nobody could tell which service an error comes from. Cleaning up also took one click per issue.

## Decision
- Every event names its application in `app`. The API requires it: an event without it is refused with 400 (`invalid` in a batch).
  In the client `app` is a required option and `Lighty.init` throws without it, so a missing name is found at the first start.
- The name is a part of the issue id: the same error of two applications is two issues, each with its own counter, status and e-mail.
  Issues and events from before this change have no name and keep their ids.
- A project is a group of applications. The lists show the name, filter by it (`?app=`) and count the issues of each.
- `/app/api/issues` lists the issues of every project.
- `/app/api/issues/bulk` resolves, reopens or deletes up to 1000 issues. Deleting removes the events first, then the issue: a call that
  failed leaves the issue on the list and can be repeated. It is permanent, the app asks before it.

## Consequences
- Breaking for clients: version 0.1.x of the library does not send `app`, so its events are refused and lost. Applications must be deployed
  with 0.2.0 **before** the server.
- After an application starts to send its name, its known errors appear once more as new issues, with one e-mail each. The old ones stop
  counting and can be deleted.
- Renaming an application starts new issues as well.
- A shared DSN means a shared key: rotating it touches every application of the project.
