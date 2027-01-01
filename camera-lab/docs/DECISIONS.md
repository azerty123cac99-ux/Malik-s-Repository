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

## Camera

- The last start or stop wins. A late stream from an older call is stopped at once, so only one camera track can be live.
- "Camera opens" passes only after a real video frame arrives (limit: 8 seconds).
- A selected camera is requested as an ideal `deviceId` without `facingMode`, because the two can conflict. IDs stay in memory.
- Cold launch passes after 10 launches with no failure. The number is `COLD_LAUNCH_TARGET` in `src/camera/coldLaunch.ts`.
- The background test fails if the camera does not continue by itself, also if a restart then works.

## Capture and export

- Method A asks for the maximum size, and also runs with no size, because WebKit can select a small size by default. It fails if the preview stops after the photo.
- A capture failure stays visible until the same camera, stream and method work again.
- Method C never guesses a cancel. Its capture time is "Not measured", because it would include the time that the owner needs.
- At most 6 photos stay in memory. The original file is never changed. A mirrored photo is a second, re-encoded file.
- "Pass" for a photo quality scene means that the scene is complete and rated, not that the quality is good.

## Offline and privacy

- The service worker is hand-written. The build makes the file list with SHA-256 values. The version is a hash of all files and of the header rules.
- The page shows "Offline ready" only after it reads every file back from the cache and the SHA-256 matches.
- A new version waits until the owner presses the update button, or until the app is fully closed and opened again. The button does not work during a test or while the camera is live.
- The CSP is the starting policy from the project, without changes. The WASM needs `'wasm-unsafe-eval'`. No external origin is allowed.
- MediaPipe tries to send a log to `odml.pa.googleapis.com`. The CSP blocks it. The app counts CSP events and, separately, calls to other origins, because a browser can omit the event in a worker.
- `robots.txt` allows crawling on purpose, because a crawler must read the page headers to see `noindex`.
- The compatibility date is the newest date that the installed Wrangler supports.

## Detection

- Detection runs in a module worker, one worker for each loaded model. The app ends the worker on close, which releases its WASM memory.
- The app does not use `FilesetResolver`. It imports the MediaPipe module loader itself. Thus one WASM build (13.8 MB) is enough for the worker and for the main-thread fallback.
- Load order with GPU selected: worker GPU, worker CPU, page GPU, page CPU. The panel shows which one is active and the exact error of each failure. CPU mode also needs WebGL2.
- "GPU" means that the model loaded with the GPU setting and a first inference worked. MediaPipe does not report where each part runs.
- "Dropped" is a new camera frame that did not go to the model, because the model was busy.
- The model load and the first 5 results are not in the timed statistics. If the owner cancels or leaves the app, the test is "Not tested" with a reason. If the camera, the detection or the sensors stop, it is a Fail.
- The model file is loaded from the address of the app. MediaPipe 1.5.0 does not store it elsewhere by default, as far as the source code shows.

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
