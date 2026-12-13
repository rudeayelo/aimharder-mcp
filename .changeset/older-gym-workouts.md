---
"aimharder-mcp": minor
---

Older gym workouts can now be found and prepared for publication, up to about seven weeks back. Before, `get_published_workouts` and `prepare_activity_publication` only looked at the newest page of the gym feed, about the last eight or nine days, so an older WOD came back as unavailable or `missing`. The gym feed is now read page by page, up to six pages. `get_published_workouts` reports how far it searched in its coverage (`pagesRead`, `searchedBackTo`, `endOfFeed`, `stopReason`). A `missing` source now says how many pages were read and back to which date.
