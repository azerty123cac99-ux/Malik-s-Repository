# Models and WASM files

All files come from this site. The app does not download a model or a script from another server.

## Models

| File in `public/models` | Use | Size (bytes) | License |
|---|---|---|---|
| `efficientdet_lite0.tflite` | Object detection (primary) | 4,602,795 | Apache 2.0, from a model card for this exact file. See the limits below |
| `face_landmarker.task` | Face points (optional) | 3,758,596 | Apache 2.0, from the model cards |
| `pose_landmarker_lite.task` | Body points (optional) | 5,777,746 | Apache 2.0, from the model card |

SHA-256:

```
0720bf247bd76e6594ea28fa9c6f7c5242be774818997dbbeffc4da460c723bb  efficientdet_lite0.tflite
64184e229b263107bc2b804c6625db1341ff2bb731874b0bcc2fe6544e0bc9ff  face_landmarker.task
59929e1d1ee95287735ddd833b19cf4ac46d29bc7afddbbf6753c459690d574a  pose_landmarker_lite.task
```

Sources (official Google storage, fixed version folder `1`):

- https://storage.googleapis.com/mediapipe-models/object_detector/efficientdet_lite0/int8/1/efficientdet_lite0.tflite
- https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task
- https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task

### How the licenses were checked

- **Face.** The `.task` file contains a face detector, a face landmark model and a blendshape model. The text of these Google model cards was read, and each says "Licensed under Apache License, Version 2.0": "MediaPipe BlazeFace (Short Range)", "MediaPipe Face Mesh V2" and "Blendshape V2". The cards are at `storage.googleapis.com/mediapipe-assets/`. The `.task` file itself has no license text.
- **Pose.** The model card "BlazePose GHUM 3D" covers the Lite model and says "Licensed under Apache License, Version 2.0". The `.task` file itself has no license text.
- **Object.** Checked on 2027-01-01. The repository `litert-community/MediaPipe-ObjectDetector-EfficientDet-Lite0` on Hugging Face (revision `2c3b3e2fc45b9fddf8ef8ad03a63ca874458add6`) contains `efficientdet_lite0_int8.tflite`. Hugging Face lists the same size (4,602,795 bytes) and the same SHA-256 (`0720bf24…c723bb`) as the file in this app. So it is the same file. Its model card says `license: apache-2.0`, and "Distributed under Apache License, Version 2.0 alongside the MediaPipe release artifacts". It also names the Google storage address as the source.

  What is still uncertain:
  - The license statement is on the card, not in the file. The metadata in the file has no license text.
  - The card is from the LiteRT Community organization. Hugging Face does not show this organization as verified. The single upload is from the account `schmidt-sebastian`. This session did not confirm that the account speaks for Google.
  - The Google documentation page for the object detector could not be opened from the build session, so there is no second confirmation from Google itself.
  - The model was trained with the COCO photos. The card does not speak about the rights in those photos.

  Conclusion: this is direct evidence for Apache 2.0, and it is sufficient for this private test. Before a commercial release, check the Google page also. This is not legal advice.

## What the object model knows

The label list inside the file has 90 places. 10 are empty (`???`), so there are **80 object names**:

person, bicycle, car, motorcycle, airplane, bus, train, truck, boat, traffic light, fire hydrant, stop sign, parking meter, bench, bird, cat, dog, horse, sheep, cow, elephant, bear, zebra, giraffe, backpack, umbrella, handbag, tie, suitcase, frisbee, skis, snowboard, sports ball, kite, baseball bat, baseball glove, skateboard, surfboard, tennis racket, bottle, wine glass, cup, fork, knife, spoon, bowl, banana, apple, sandwich, orange, broccoli, carrot, hot dog, pizza, donut, cake, chair, couch, potted plant, bed, dining table, toilet, tv, laptop, mouse, remote, keyboard, cell phone, microwave, oven, toaster, sink, refrigerator, book, clock, vase, scissors, teddy bear, hair drier, toothbrush.

Limits:

- It does not recognise scenes. A sunset, a landscape or architecture has no label.
- It can miss luxury objects or give them another name. There is no label for a watch, jewellery, a perfume bottle or a shoe. A perfume bottle can appear as "bottle" or not at all.
- The app shows at most 5 objects with a confidence of 40% or more. These limits are in `src/detection/config.ts`.
- For an object that the model does not know, tap-to-select is the fallback.

## WASM files

`npm run prepare:assets` copies two files from the npm package `@mediapipe/tasks-vision` 1.5.0 (Apache 2.0, from `package.json` and `LICENSE` in the package) to `public/mediapipe`. Git ignores this folder.

| File | Size (bytes) | SHA-256 |
|---|---|---|
| `vision_wasm_module_internal.js` | 345,266 | `359a23ccd39f2f4184bc5938d5788c859eff7f0760c36dc29b5facc3522210c8` |
| `vision_wasm_module_internal.wasm` | 13,793,942 | `9551169cf8ba633aef26ce709ec4fc9084540b119706440f66ce8f967418cf1a` |

The script stops the build if the package is not exactly 1.5.0, or if a WASM file or a model is missing or has another size.

## How MediaPipe 1.5.0 is used

These points come from reading `vision_bundle.mjs` and from desktop tests in Chromium. They are not proof for iPhone.

- **One WASM build for the worker and the page.** On a page, MediaPipe loads its loader with a classic script tag. This cannot load the module build. MediaPipe also clears the loader after each use, and a second import does not run it again. So the app imports the loader itself, sets `ModuleFactory` before each load and gives MediaPipe an empty loader path. This avoids a second WASM file of 14 MB.
- **Own canvas.** Without a canvas, MediaPipe reads the Safari version from the user agent. The app gives it a canvas, so this check is not used.
- **Model as a same-origin URL.** With a URL, MediaPipe puts the model in its own file memory. A buffer would be copied into the graph settings and need more memory.
- **No hidden storage.** MediaPipe does not write to Cache Storage or to the private file system (OPFS). It has code for an experimental "cross-origin storage" browser feature, but only if the app turns it on. The app does not. Only the service worker of this app stores files for offline use.
- **Logging.** MediaPipe collects usage counts and sends them with `fetch` to `odml.pa.googleapis.com` after 60 seconds or when a model closes. The security policy blocks this request. After one failure, that model instance stops trying. So expect about one blocked attempt for each model load.
- **CPU also needs WebGL2.** MediaPipe copies each camera frame through WebGL, also with the CPU setting.
- **"GPU" has a limit.** MediaPipe does not report where each part runs. The app shows GPU only if the model loaded with this setting and a first test inference worked. If the MediaPipe log shows a CPU part, the app says so.

- **GPU and CPU can give different results.** In the desktop test with one photo, the GPU setting gave lower confidence values than the CPU setting, and for some frames it named a dog "cat". The desktop GPU was simulated by software, so this proves nothing for the iPhone. Mark results with both settings on the phone.

## License text

The WASM files and the models are used unchanged. The Apache 2.0 text is in `node_modules/@mediapipe/tasks-vision/LICENSE`, and the notices of its parts are in `NOTICE` next to it.
