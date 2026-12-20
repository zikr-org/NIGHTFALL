# Sprint 13 — Performance Telemetry

## Delivered
- Added a lightweight frame-rate and frame-time monitor to the HUD.
- Added sustained low-FPS warnings after repeated one-second windows under 30 FPS.
- Kept the monitoring logic allocation-light and independent of gameplay systems.

## Limitations
- This sprint adds measurement/diagnostics, not automatic render-resolution scaling.
- Mobile/desktop profiling and actual adaptive-quality tuning must be completed on representative devices.
