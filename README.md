# Reality Swap Studio — Alpha 0.2

A lightweight installable web app for local video compositing, designed for testing on modest Android phones.

## Publish this repository

This repository's exact GitHub name is `reality-swap-studio.` (including its final period).

1. Open repository Settings → Pages.
2. Choose Deploy from a branch, branch `main`, folder `/ (root)`, then Save.
3. Open this URL in Chrome on Android: https://laveshrawal05-hub.github.io/reality-swap-studio./
4. Use Chrome's menu → Install app / Add to Home screen.

## First run

1. Connect to Wi-Fi and open the app.
2. Choose a short 5–10 second video.
3. Choose a close-up face image or transparent character-head PNG. A thumbnail appears immediately after import.
4. Tap Load face engine. It can detect the current paused video frame; playing is not required to make the first detection.
5. After a face is detected, the selected image is placed on the face in the composition preview. Use size and vertical controls to adjust.
6. Choose a background preset or import a background image. The person segmentation model downloads only when requested.
7. Confirm permission to use the media, then Export.

## Alpha 0.2 fixes

- Face image import now shows an immediate thumbnail, independently of tracking.
- Composition preview does not depend on the export-consent checkbox.
- Face tracking runs on the paused frame after video data is loaded.
- Uses FilesetResolver.forVisionTasks(...) and an explicit WebAssembly fileset.
- Background segmentation remains optional.

## Limitations

This is a tracked image-compositing prototype, not a neural face identity-transfer system. It does not synthesize hidden face angles. A single frontal image will be imperfect during large head turns. Video recording exports MP4 only if the browser supports it; otherwise WebM is used. The browser and device determine actual speed and supported output.

The app does not upload selected footage or images. First-time model/runtime downloads require internet. Use only media and likenesses you own or are authorised to edit. Export is marked EDITED MEDIA.

## Technology

- MediaPipe Tasks Vision Face Landmarker and Image Segmenter
- Canvas 2D compositing
- Canvas captureStream + MediaRecorder
- PWA service worker for app-shell caching
