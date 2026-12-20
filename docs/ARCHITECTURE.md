# NIGHTFALL — Architecture

## Client
- Vite + TypeScript.
- PlayCanvas Engine for rendering and gameplay.
- Feature modules under `src/game`.
- Adaptive quality selected from device capability and measured frame time.
- GLB assets with compressed textures (KTX2) and geometry compression where appropriate.

## Future online services
- Dedicated authoritative Colyseus server for room state and gameplay validation.
- Supabase for identity, durable progression and cloud saves.
- Cloudflare CDN/R2 (subject to storage choice) for large game assets.
- Vercel for the web shell and static client delivery, not persistent game sockets.

## Offline
- Cache application shell and versioned core assets with a Service Worker.
- IndexedDB for local save data.
- First visit requires network to download the offline package.
- Cloud sync is optional and conflict-aware when the player signs in again.

## Security
- Never trust client-reported health, inventory, damage, enemy state or puzzle completion in online mode.
- Validate session membership and actions on the authoritative room server.
- Keep Supabase service-role credentials server-side only.
