# Camera Lab

Camera Lab is a small test app for one iPhone. It measures what the browser can really do with the camera. It is **Phase 0**: a diagnostic tool, not the camera product.

## What it tests

In the order of the owner's priorities (photo quality, camera reliability, guidance speed):

1. Environment: screen, browser features, service worker.
2. Camera reliability: start, stop, 10 cycles, return from background, cold launch.
3. Capture: three methods side by side (`takePhoto`, video frame, native iPhone camera).
4. Photo quality: five guided scenes with owner ratings, and a photo from the Apple Camera app as a reference.
5. Export: share sheet, and touch and hold.
6. Exposure: histogram, near-black and near-white pixels, clipped highlights, camera controls.
7. Object detection on the device, and tap to select.
8. Orientation sensors: roll, pitch, noise, update rate.
9. Main workload: detection, exposure analysis and sensors together for 5 minutes.
10. Image orientation, mirror and front camera.
11. Offline use and blocked connections.
12. Face and pose detection (optional).
13. Report.

## Limits

- **Nothing here is proven on iPhone until the owner tests it on the iPhone.** Desktop tests show only that the code runs in a desktop browser.
- The app cannot know if a photo is in Photos. The owner must look.
- The app cannot prove that there is no network traffic. It shows which external connections the browser policy blocked.
- Exposure values come from processed 8-bit video, not from raw sensor data.
- The object model knows a fixed list of common objects. See [docs/MODELS.md](docs/MODELS.md).
- There are no composition suggestions, guides, filters, shooting modes or accounts.

## Privacy

Photos and video stay in the memory of the phone. There is no server code, no analytics and no upload. The report has measurements, errors and answers only. It leaves the phone only if the owner copies or shares it.

## Commands

Use the Node version in `.nvmrc`. Run the commands in this folder.

| Command | Purpose |
| --- | --- |
| `npm ci` | Install |
| `npm run dev` | Development server (no service worker, no security headers) |
| `npm run typecheck`, `npm run lint`, `npm test` | Checks |
| `npm run build` | Production build in `dist`, with file checks |
| `npm run preview` | Serve `dist` locally with the real headers |
| `node scripts/desktop-check.mjs` | Desktop browser check of the production build. Needs Playwright with Chromium on the computer |

## Documents

- [docs/DEPLOY.md](docs/DEPLOY.md): put the app online, step by step.
- [docs/TEST-GUIDE.md](docs/TEST-GUIDE.md): checklist for the iPhone.
- [docs/DECISIONS.md](docs/DECISIONS.md): technical decisions and future targets.
- [docs/MODELS.md](docs/MODELS.md): detection models, hashes and licenses.
