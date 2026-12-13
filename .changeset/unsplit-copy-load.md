---
"aimharder-mcp": patch
---

`prepare_activity_publication` now prepares gym workouts where an exercise has a single load, such as `40` %RM. Before, the whole workout was rejected with `INVALID_ACTIVITY_SOURCE` because the Copy source mirrors that load into its alternative fields. Any other difference between the gym workout and its Copy source is still rejected.
