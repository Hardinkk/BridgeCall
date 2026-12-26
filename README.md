# BridgeCall

A two-person, browser-based English ↔ Russian call with live translated captions and natural neural voice output.

## What is included

- **Shareable two-person rooms** — the host creates a room and shares `/join/ROOMCODE`; guests need only a browser.
- **Independent language selection** — each participant chooses English or Russian on join and can change it in Call settings.
- **WebRTC audio and video** — camera can be on or off, and can be toggled during a call without leaving the room.
- **Two-way translation** — browser speech recognition sends final phrases to the server, which translates them for the other participant.
- **Live subtitles** — original and translated text appear in the transcript and as a live caption overlay on the video.
- **Natural translated voices** — Microsoft Edge neural voices (`en-US-AriaNeural` and `ru-RU-SvetlanaNeural`) through `node-edge-tts`, with Google voice and browser-voice fallbacks.
- **Configurable original audio** — choose translated-only, original + translation, or original-only. The original-speaker volume is adjustable in the mixed mode.
- **Text fallback** — type a message if speech recognition or microphone permission is unavailable.
- **Responsive interface** — desktop and mobile layouts, invite copying, connection status, and camera-off placeholders.

## Run locally

```bash
npm install
npm run build
npm start
```

Open `http://localhost:3000`. The server binds to `0.0.0.0`, so it also works with the Arena live preview.

For frontend development with hot reload, run the API server and Vite in separate terminals:

```bash
npm start
npm run dev
```

Vite proxies `/api` and `/socket.io` to port 3000. The production server serves the compiled app and the socket endpoint from the same origin.

## How a call works

1. The host selects a name, language, and optional camera, then creates a room.
2. The guest opens the shared link, selects their name and language, and joins.
3. Socket.IO exchanges WebRTC offers, answers, and ICE candidates. Media itself travels peer-to-peer.
4. SpeechRecognition produces final phrases in the speaker's language. The server translates the phrase for the other participant's selected language and broadcasts the caption.
5. The receiving browser requests neural speech for the translated text. Original WebRTC audio remains muted by default; the audio settings control whether it is mixed in or used alone.

## Configuration and deployment notes

- Rooms are intentionally ephemeral and stored in memory. Restarting the server ends existing rooms; there is no database or account requirement.
- Microphone and camera access requires a secure context (HTTPS) or localhost. Guests do not need to install anything.
- Speech recognition availability depends on the browser. Chrome and Edge provide the best experience; the typed-message fallback works elsewhere.
- The default WebRTC configuration uses public STUN servers. For a production deployment across restrictive NATs, add TURN credentials to the `RTCPeerConnection` `iceServers` configuration.
- Translation currently uses MyMemory with a Google Translate fallback, and speech uses Edge neural TTS with Google/browser fallbacks. These public providers are best-effort and may have quotas or availability limits. For a high-volume production service, replace them with your preferred managed translation and TTS providers.
- The app does not record calls or store transcripts. Captions live only in the current browser session.

## Main files

- `src/App.jsx` — landing, create-call, and shared-link join screens
- `src/ActiveCall.jsx` — WebRTC session, speech recognition, captions, audio settings, and call controls
- `src/ui.jsx` — shared visual components and profile storage
- `server/index.js` — Express API, ephemeral rooms, and Socket.IO signaling
- `server/services.js` — translation and neural voice providers
