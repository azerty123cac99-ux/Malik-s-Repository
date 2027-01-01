# iPhone test guide

Do all steps in **Safari** first. Then do them again in the **Home Screen app**. The two can behave differently.

You need about 60 minutes for the full test. Steps marked (optional) can wait.

Before you start: charge the phone to 50 % or more, turn Low Power Mode off, turn the rotation lock off, and use Wi-Fi.

The app never says that a photo is in Photos. Only you can check that.

## Part A: Safari

1. Open the app address in Safari.
2. **1. Environment**: type your iPhone model and iOS version.
3. **11. Offline and privacy**: wait for "Offline ready". Then tap "Test the block".
4. **2. Camera reliability**: start the rear camera and tap Allow. Run the 10-cycle test. Then go to the Home Screen for 10 seconds, come back, and check the preview.
5. **3. Capture comparison**: run A (both streams), B and C. Compare the three photos with the zoom view.
6. **5. Export**: share one photo and choose "Save Image". Open Photos and check it. Then answer the questions. Do the same with touch and hold.
7. **6. Exposure**: start the analysis. Point the phone at a dark place, then at a window. Run "Test camera controls".
8. **7. Object detection**: load the model and tap "Run". Point the phone at a cup, a chair or a bottle. Hold a result and mark each label. Tap an object that the app does not know. Run the 30-second test.
9. **8. Orientation sensors**: start the sensors and tap Allow. Do the three positions.
10. **9. Main workload**: run the 5-minute test. Do not lock the phone and do not leave the app. Feel if the phone becomes hot.
11. **10. Image orientation**: tap "Start overlay" and point the phone at an object until a box appears. Hold the phone upright, tap "Take a test photo", and answer the questions. Turn the phone to its side and do it again. Then do the same with the front camera.
12. **4. Photo quality**: do the five scenes when you can. They do not need to be on the same day. Photos disappear when the app closes, so rate each scene immediately. For each scene:
    - First open the Apple Camera app, use normal photo mode at 1x, and take one photo. Do not edit it. This is the reference D.
    - Then, from the same position, take A, B and C in Camera Lab.
    - Tap "Choose D", then "Photo Library", and choose the Apple Camera photo. Rate all four.
    - D does not change the result of the test. It shows how far A, B and C are from the best photo of your iPhone. Apple Camera photos can look brighter in Photos than here, because Photos can show HDR. Compare them in Camera Lab, not in Photos.
13. **12. Face and pose** (optional).
14. **13. Report**: tap "Copy report" and send the text.

## Part B: Home Screen app

1. In Safari, tap Share, then "Add to Home Screen". Open Camera Lab from its icon.
2. Check that the top of the app says "Home Screen app".
3. Do Part A again. Scenes (step 12) need only one of the two, but the Home Screen app is the more useful one.
4. **Cold launch**, 10 times over one or two days: close the app fully (swipe up, then swipe the app away). Open it. Start the camera. Then tap "Camera opened" or "Camera failed" in part 2.
5. **Airplane mode**: follow the guide in part 11.
6. Send the second report.

## If something fails

Do not try to hide a failure. A failure is a useful result. Write what you saw, copy the report, and continue with the next part.
