# Virtual Lab A07

Run `python -m http.server 8000` from repository root and open http://localhost:8000. Internet is required to load the pinned MediaPipe runtime and pose model; camera frames are processed locally by the application. Do not use file://. Camera permission required.

Run `node --test tests/*.test.mjs` with Node 22.

Manual acceptance: start/stop camera, deny permission, detect pose, verify overlay alignment, test occlusion, change stimulation parameters, export JSON. Verify browser network behavior and dependency availability. No clinical validation. No anatomical 3D assets or face/hand tracking yet. No video generation or paid API calls.
