# 0009. Deleting a project

- Status: Accepted
- Date: 2026-12-26
- Commit: this commit

## Context
Projects could only be created and renamed. Test projects stayed on the list for good, with their issues and events.

## Decision
- `DELETE /app/api/projects/:slug` (session) and `DELETE /api/projects/:slug` (Bearer) delete the project with all its
  issues and events, for good. There is no trash. The app asks to type the slug first.
- Order: the project stops taking events (in memory, `ProjectKeyVerifier.whileClosed`), then its issues, its events in
  batches of 500 and at the end the project itself. When something fails on the way the project is still on the list, takes events
  again and can be deleted again.
- An event that waited in the queue is dropped by the ingest worker when its project is gone; an e-mail about a deleted
  issue is skipped. Neither is an error.

## Consequences
- The ingest worker asks for the project of every event (from the cache of `ProjectKeyVerifier`).
- Apps with the old DSN get 401 and the client drops their events. A new project with the same slug has a new key.
- An event being stored in the moment of deleting can be left behind; it is not visible anywhere.
- CouchDB frees the disk space of deleted documents at its next compaction.
