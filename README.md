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
* **Virtual display/GPU audit:** Inspects WebGL renderer details to flag VM-based or virtual/remote drivers (e.g., Citrix, VirtualBox, VMware, SwiftShader, basic software renderers) commonly used for remote access or screen routing.
* **Virtual Device Auditing:** Enumerates active media input devices to detect and log virtual cameras/mics (e.g., OBS Virtual Camera, VB-Audio, Voicemeeter) routing unauthorized feeds.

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
