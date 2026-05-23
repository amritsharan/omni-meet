# Omni-Meet (Premium Google Meet Clone with Proctoring)

Omni-Meet is a premium, feature-rich Google Meet clone. In addition to high-fidelity audio/video conferencing, collaborative whiteboarding, and real-time live captions, Omni-Meet is equipped with a **Proctoring & Security Heuristics Engine** specifically designed to detect cheating, tab-switching, and unauthorized remote access.

---

## 🚀 Features

### 1. High-Fidelity Conferencing & Collaboration
* **WebRTC Video & Audio:** Peer-to-peer communication with dynamic grid layout adjustments.
* **Screen Sharing:** Seamlessly share your screen with other participants in real-time.
* **Collaborative Whiteboard:** A shared whiteboard canvas with real-time sync for drawings, annotations, and clearing.
* **Live Auto-Captions:** Built-in Speech Recognition to generate and overlay real-time captions for participants.
* **Meeting Lobby:** A professional entry lobby to pre-configure camera/microphone settings and test feeds before joining.
* **In-Meeting Features:** Chat sidebar, hand raising notifications, interactive participant lists, and meeting code copy badge.

### 2. 🛡️ Proctoring & Security Heuristics (Anti-Cheating & Remote Access Detection)
Omni-Meet includes background security checks to assist hosts and examiners in conducting secure meetings and exams:
* **Tab Switch / Focus Blur Detection:** Automatically registers and broadcasts security alerts when the participant switches tabs or clicks outside the meeting window.
* **Clipboard Auditing:** Flags copy-and-paste events inside the application (frequently used with external AI assistants or search tools).
* **Virtual Display & GPU Auditing:** Sniffs WebGL renderers and vendor profiles to immediately catch virtual machines or remote desktop tools (e.g., AnyDesk, UltraViewer, TeamViewer, RemotePC, Citrix, VirtualBox, VMware, SwiftShader).
* **Virtual Device Auditing:** Enumerates system audio/video inputs to flag virtual drivers (e.g., OBS Virtual Camera, AnyDesk Audio, VB-Cable, Voicemeeter) routing artificial feeds.
* **Capped Display Refresh Rate Sniffing (FPS Auditing):** Approximates screen refresh rate via browser loop timing. Remote viewer engines (RDP, TeamViewer, UltraViewer) throttle rendering to save bandwidth (usually <= 30 FPS). If focused screen updates are capped at low refresh rates, an alert is triggered.
* **Synthetic Cursor Warp Auditing:** Tracks mouse movement velocities. Remote operators control clients via simulated input injection, causing the cursor to "teleport" across large distances instantaneously (e.g., >350px in <15ms) without natural physical acceleration paths.
* **Enforced Entire Screen Sharing:** Audits screensharing tracks. If a participant attempts to hide background remote access software (like AnyDesk) by sharing only a single application window or browser tab, the engine fires a restricted screenshare warning.

---

## 🛠️ Tech Stack

* **Frontend:** HTML5 (Semantic), Vanilla CSS3 (Custom Dark Theme & Glassmorphism UI), Vanilla Javascript (ES6)
* **Real-time Communication:** WebRTC (PeerConnection API), WebSockets via Socket.io
* **Backend:** Node.js, Express
* **Other Browser APIs:** Web Speech API (Speech Recognition), Canvas API, WebGL API

---

## 📦 Getting Started

### Prerequisites
* [Node.js](https://nodejs.org/) installed (v16+ recommended).

### Installation & Run

1. Navigate to the project directory:
   ```bash
   cd "google meet clone"
   ```

2. Install the backend dependencies:
   ```bash
   npm install
   ```

3. Start the application server:
   ```bash
   npm start
   ```

4. Open your browser and navigate to:
   * **[http://localhost:3000](http://localhost:3000)**

---

## 💻 Project Structure

```text
├── public/                  # Frontend assets
│   ├── css/                 # Custom stylesheet files
│   ├── js/                  # Client logic
│   │   ├── main.js          # Main landing configuration
│   │   ├── lobby.js         # Lobby page setup and devices selector
│   │   ├── room.js          # Core WebRTC signaling, WebGL checks, and proctoring
│   │   ├── speech.js        # Speech recognition & transcription
│   │   └── whiteboard.js    # Canvas whiteboard coordination
│   ├── index.html           # Main landing entry page
│   ├── lobby.html           # Media pre-test lobby page
│   └── room.html            # Main conferencing page
├── server.js                # Express & Socket.io server coordinator
├── package.json             # Node dependencies and execution script
└── README.md                # Project documentation
```

---

## 🤝 How WebRTC & Proctoring Works

1. **Signaling Server:** The Express & Socket.io server (`server.js`) acts as the signaling channel. It registers joined sockets, syncs the list of peers in rooms, and relays SDP offers, answers, and ICE candidate exchange signals.
2. **Mesh P2P Connection:** Once the handshake is complete, data is streamed directly between client browsers via WebRTC peer connections.
3. **Security Broadcasting:** The heuristics engine in `public/js/room.js` checks the GPU renderer properties and enumerates devices on startup. When an event (like a tab blur or VM GPU driver check) fires, it emits a `security-alert` payload via Socket.io, broadcasting it to all other peers (including the meeting host) in real-time.
