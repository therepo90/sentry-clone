# 0010. Resolving an issue resets its counter

- Status: Accepted
- Date: 2026-12-28
- Commit: this commit

## Context
The number of events of an issue comes from its stored events. An issue that was fixed and came back showed all of them (15 000), so
nobody could see how often it happens after the fix.

## Decision
- Resolving writes `countedFrom` to the issue. The counter shows only events received after it, on the list and on the issue page.
- The events are not deleted: the stack traces, "first seen" and the charts of days stay.
- An issue that comes back keeps `countedFrom`. Reopening by hand takes the reset back, for a wrong click.
- The view `issue_stats` has the time of the event in its key, so CouchDB counts from a given moment.

## Consequences
- After the deploy CouchDB builds its views again; the first page load takes longer.
- The total of a project on the overview still counts all of its events.
- Issues resolved earlier use `resolvedAt`. Those that had come back before this change count from zero after the next resolve.
