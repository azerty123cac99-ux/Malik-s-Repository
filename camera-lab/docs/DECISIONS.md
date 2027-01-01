# Decisions

## Place of the code

The app is in the folder `camera-lab` of an existing repository, because no repository existed for it. It has its own `package.json` and shares no code with the other app. The folder can move to its own repository later without changes.

## Dependencies

| Package | Why |
| --- | --- |
| `react`, `react-dom` | User interface. Required by the project. |
| `@mediapipe/tasks-vision` 1.5.0 (exact) | On-device detection. Exact version, because the WASM files and the code must match. |
| `vite`, `@vitejs/plugin-react` | Build and development server. |
| `typescript`, `@types/*` | Strict type checks. |
| `vitest` | Unit tests for pure logic. |
| `oxlint` | Lint. One package, and no plugin chain. |
| `wrangler` | Cloudflare deploy command, and a local server that applies the real `_headers` file. |

`package.json` has an `overrides` entry for `ws`. Wrangler uses it on the developer computer only. The override takes the version that fixes known security reports. Nothing of it is in the app.

There is no router, no state library, no chart library, no PWA plugin and no CSS framework.

## Structure

- One page and no router. Nothing changes the URL, the hash or the history, because Home Screen apps on iOS have had camera faults after route changes.
- All panels stay mounted when they are closed, so a running test does not stop. The camera preview is outside the panels and is never hidden.
- Only `src/camera` calls `getUserMedia`.
- Detection gives plain typed data (`src/shared/detectionData.ts`). It has no composition logic. A later composition engine can use the same data.
- The preview crop and mirror are one pure function (`src/camera/previewTransform.ts`), used for every overlay from landmarks or boxes.

## Results

- "Pass" comes only from a measurement or from an answer of the owner. Each test says what "Pass" means.
- Results are saved separately for Safari and for the Home Screen app.
- Two layers keep private data out of the report. Modules do not store it, and `src/diagnostics/redact.ts` removes forbidden keys, IDs, data URLs and nested data before each save and before each report.

## Exposure analysis

- It is arithmetic on a copy of the frame, 160 px wide, about 3 times per second, in its own worker. It is not AI.
- All limits are in `src/exposure/config.ts`.
- The input is processed 8-bit video. Raw sensor data is not available to a browser. Small bright points can disappear in the small copy.
- The clipped-highlight overlay is a canvas with the shape of the frame. CSS puts it on the video with the same crop and mirror.
- Camera controls: the app changes only controls that `getCapabilities()` exposes, reads the value back, and restores it. It never simulates exposure with a brightness filter. Each call repeats the stream constraints, because `applyConstraints` replaces the old ones.

## Orientation sensors

- Roll and pitch come from the direction of gravity, not from the separate beta and gamma angles. Those angles jump when the phone is upright.
- Roll has no meaning when the camera points straight down. There, the app shows left/right and front/back tilt from flat.
- "Set as level" is saved separately for portrait, landscape and pointed down.

## Future targets (not built)

These values are for a later phase. **Nothing in this app uses them.** All must be configurable.

| Target | Value |
| --- | --- |
| Horizon tolerance | +/-1 degree |
| Portrait headroom | 5-10 % |
| Eye position | near the upper third |
| Framing tolerance | 5 % |
| Stable alignment before green confirmation | 500 ms |
