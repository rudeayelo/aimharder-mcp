---
"aimharder-mcp": patch
---

No change to how the local server behaves: booking, cancellation and activity publication still need a gym zone set in `AIMHARDER_GYM_TIME_ZONES` and still fail with `CONFIRMED_GYM_TIME_ZONE_REQUIRED` without one. The shared client gains an internal option, off by default and not read from the environment, that lets the hosted service run these actions under its assumed `Europe/Madrid` zone. The write-confirmation guide now mentions that hosted exception.
