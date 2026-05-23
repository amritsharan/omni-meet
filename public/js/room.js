// Parse room code
const urlParams = new URLSearchParams(window.location.search);
const roomCode = urlParams.get('room');

// Check nickname
const userName = sessionStorage.getItem('meet_userName');
if (!roomCode || !userName) {
  // If missing info, redirect back to lobby (which will redirect to index if room is missing)
  window.location.href = `/lobby.html?room=${roomCode || ''}`;
}

// Display room code in bottom left and header title
document.getElementById('room-code-text').textContent = roomCode;
document.title = `Meeting (${roomCode}) - Google Meet Clone`;

// State Variables
const userId = 'user-' + Math.random().toString(36).substring(2, 9);
let localStream = null;
let screenStream = null;
const peers = {}; // Structure: { socketId: { pc, userName, userId, stream, videoCard } }

// Media toggle states
let isMicActive = sessionStorage.getItem('meet_micActive') === 'true';
let isCamActive = sessionStorage.getItem('meet_camActive') === 'true';
let isSharingScreen = false;
let isHandRaised = false;

// Audio Context for speaking visualizers
let audioContext = null;

// Socket.io initialization
const socket = io();

// WebRTC STUN configurations
const iceConfiguration = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
    { urls: 'stun:stun2.l.google.com:19302' }
  ]
};

// UI Elements
const videoGrid = document.getElementById('video-grid');
const localVideo = document.getElementById('local-video');
const localVideoCard = document.getElementById('local-video-card');
const localAvatarPlaceholder = document.getElementById('local-avatar-placeholder');
const localAvatarText = document.getElementById('local-avatar-text');
const localMicStatusBadge = document.getElementById('local-mic-status-badge');
const localHandStatusBadge = document.getElementById('local-hand-status-badge');

// Bottom Control Shelf Buttons
const micBtn = document.getElementById('btn-room-mic');
const camBtn = document.getElementById('btn-room-cam');
const screenBtn = document.getElementById('btn-room-screen');
const captionsBtn = document.getElementById('btn-room-captions');
const whiteboardBtn = document.getElementById('btn-room-whiteboard');
const handBtn = document.getElementById('btn-room-hand');
const leaveBtn = document.getElementById('btn-room-leave');

// Sidebar triggers & panels
const chatBtn = document.getElementById('btn-chat-drawer');
const peopleBtn = document.getElementById('btn-people-drawer');
const infoBtn = document.getElementById('btn-info-drawer');

const chatSidebar = document.getElementById('chat-sidebar');
const peopleSidebar = document.getElementById('people-sidebar');

const chatCloseBtn = document.getElementById('btn-close-chat-sidebar');
const peopleCloseBtn = document.getElementById('btn-close-people-sidebar');

const chatInput = document.getElementById('chat-input');
const chatSendBtn = document.getElementById('btn-send-message');
const chatMessagesContainer = document.getElementById('chat-messages');
const chatBadgeDot = document.getElementById('chat-badge-dot');
const participantsList = document.getElementById('participants-list');

// 1. Initialize local media devices
async function initLocalMedia() {
  try {
    localStream = await navigator.mediaDevices.getUserMedia({
      video: {
        width: { ideal: 1280 },
        height: { ideal: 720 }
      },
      audio: true
    });

    localVideo.srcObject = localStream;
    localAvatarText.textContent = userName.charAt(0).toUpperCase();

    // Set initial media state as chosen in lobby
    const audioTracks = localStream.getAudioTracks();
    audioTracks.forEach(track => track.enabled = isMicActive);

    const videoTracks = localStream.getVideoTracks();
    videoTracks.forEach(track => track.enabled = isCamActive);

    updateLocalUIControls();
    
    // Initialize Web Audio context for speaking detection
    initAudioContext();
    if (isMicActive) {
      setupSpeakingDetector(localStream, 'local');
    }

    // Now connect to the socket signaling room
    connectToSignaling();
  } catch (err) {
    console.error('Error obtaining media stream:', err);
    showToast('Camera/Microphone access failed. Continuing audio/video muted.');
    
    // Create empty stream so page doesn't crash
    localStream = new MediaStream();
    isMicActive = false;
    isCamActive = false;
    updateLocalUIControls();
    connectToSignaling();
  }
}

function initAudioContext() {
  try {
    window.AudioContext = window.AudioContext || window.webkitAudioContext;
    audioContext = new AudioContext();
  } catch (e) {
    console.warn('Web Audio API not supported on this browser.', e);
  }
}

// 2. Connect to socket signaling server
function connectToSignaling() {
  socket.on('connect', () => {
    console.log(`Connected to signaling server with Socket ID: ${socket.id}`);
    
    // Join room
    socket.emit('join-room', {
      roomCode,
      userId,
      userName,
      micActive: isMicActive,
      camActive: isCamActive
    });
    
    // Set up socket listeners for whiteboard and speech modules if loaded
    if (typeof setupSocketWhiteboardListeners === 'function') {
      setupSocketWhiteboardListeners();
    }
    if (typeof setupSocketSpeechListeners === 'function') {
      setupSocketSpeechListeners();
    }
    
    // Render self in participants list
    updateParticipantsList();
  });

  // When we join, the server sends details of all users currently in the room
  socket.on('all-users', (existingUsers) => {
    console.log('Existing users in room:', existingUsers);
    
    existingUsers.forEach(user => {
      // Create PeerConnection for each existing user
      // We initiate the offer since we are the newly joined client
      createPeerConnection(user.socketId, user.userName, user.userId, user.micActive, user.camActive, true);
    });
    updateParticipantsList();
  });

  // When a new user joins, they will listen for offers. We don't send offers
  // immediately, they will initiate offers to us. But we initialize their connection object.
  socket.on('user-joined', (user) => {
    console.log(`New user joined room: ${user.userName} (${user.socketId})`);
    showToast(`${user.userName} joined the meeting`);
    
    // Create PeerConnection, wait for their offer (initiate = false)
    createPeerConnection(user.socketId, user.userName, user.userId, user.micActive, user.camActive, false);
    updateParticipantsList();
  });

  // Handle incoming signaling data
  socket.on('signal', async ({ from, signal }) => {
    const peer = peers[from];
    if (!peer) {
      console.warn(`Signal received from unknown peer: ${from}`);
      return;
    }

    const { pc } = peer;

    try {
      if (signal.type === 'offer') {
        await pc.setRemoteDescription(new RTCSessionDescription(signal));
        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        socket.emit('signal', {
          to: from,
          signal: answer
        });
      } else if (signal.type === 'answer') {
        await pc.setRemoteDescription(new RTCSessionDescription(signal));
      } else if (signal.candidate) {
        await pc.addIceCandidate(new RTCIceCandidate(signal));
      }
    } catch (err) {
      console.error(`Signaling error handling peer ${from}:`, err);
    }
  });

  // When a peer turns mic/camera on/off
  socket.on('user-media-toggled', ({ socketId, userId, type, isActive }) => {
    const peer = peers[socketId];
    if (peer) {
      if (type === 'audio') {
        peer.micActive = isActive;
        const micBadge = peer.videoCard.querySelector('.status-icon-badge.muted');
        if (micBadge) micBadge.style.display = isActive ? 'none' : 'flex';
      }
      if (type === 'video') {
        peer.camActive = isActive;
        const placeholder = peer.videoCard.querySelector('.video-card-avatar');
        const videoElement = peer.videoCard.querySelector('video');
        if (placeholder && videoElement) {
          placeholder.style.display = isActive ? 'none' : 'flex';
          videoElement.style.display = isActive ? 'block' : 'none';
        }
      }
      updateParticipantsList();
    }
  });

  // When a peer raises/lowers hand
  socket.on('user-hand-toggled', ({ socketId, userId, handRaised, userName }) => {
    const peer = peers[socketId];
    if (peer) {
      peer.handRaised = handRaised;
      const handBadge = peer.videoCard.querySelector('.status-icon-badge.hand-raised');
      if (handBadge) handBadge.style.display = handRaised ? 'flex' : 'none';
      updateParticipantsList();
      
      if (handRaised) {
        showToast(`${userName} raised their hand`);
        playChime();
      }
    }
  });

  // Handle a user disconnecting
  socket.on('user-disconnected', (socketId) => {
    const peer = peers[socketId];
    if (peer) {
      showToast(`${peer.userName} left the meeting`);
      closePeerConnection(socketId);
      updateParticipantsList();
    }
  });

  // Handle proctor security alerts
  socket.on('user-security-alert', ({ socketId, userId: alertUserId, userName: alertName, type, detail, time }) => {
    if (socketId === socket.id) {
      console.warn(`Local Proctor infraction: ${type} - ${detail}`);
      return;
    }
    
    const peer = peers[socketId];
    if (peer) {
      if (!peer.infractions) peer.infractions = [];
      peer.infractions.push({ type, detail, time });
      
      // Update warning status badge on their card UI
      let warningBadge = peer.videoCard.querySelector('.status-icon-badge.warning');
      if (!warningBadge) {
        warningBadge = document.createElement('span');
        warningBadge.className = 'status-icon-badge warning';
        warningBadge.style.backgroundColor = 'var(--accent-red)';
        warningBadge.style.color = 'white';
        warningBadge.innerHTML = '<i class="material-icons" style="font-size: 14px;">warning</i>';
        
        const statusContainer = peer.videoCard.querySelector('.card-status-icons');
        if (statusContainer) statusContainer.appendChild(warningBadge);
      }
      warningBadge.title = `Alert: ${detail} (${time})`;
      warningBadge.style.display = 'flex';
      
      // Flash card border red briefly
      peer.videoCard.style.borderColor = 'var(--accent-red)';
      peer.videoCard.style.boxShadow = '0 0 15px rgba(234, 67, 53, 0.6)';
      setTimeout(() => {
        if (peer.videoCard) {
          peer.videoCard.style.borderColor = peer.speaking ? 'var(--accent-green)' : 'transparent';
          peer.videoCard.style.boxShadow = peer.speaking ? '0 0 15px rgba(52, 168, 83, 0.4)' : '0 4px 10px rgba(0,0,0,0.2)';
        }
      }, 3000);

      // Play double warning beep for proctor
      playWarningBeep();

      // Show red warning toast
      showToast(`⚠️ Alert: ${alertName} - ${detail}`, true);
      
      // Update Sidebar People list
      updateParticipantsList();
    }
  });
}

// 3. WebRTC Peer Connection logic
function createPeerConnection(peerSocketId, peerName, peerUserId, peerMicActive, peerCamActive, initiateCall = false) {
  if (peers[peerSocketId]) {
    console.warn(`Connection already exists for peer ${peerSocketId}`);
    return;
  }

  const pc = new RTCPeerConnection(iceConfiguration);
  
  const peerObj = {
    pc,
    userName: peerName,
    userId: peerUserId,
    micActive: peerMicActive,
    camActive: peerCamActive,
    handRaised: false,
    stream: null,
    videoCard: null
  };

  peers[peerSocketId] = peerObj;

  // Add all local tracks to connection
  localStream.getTracks().forEach(track => {
    pc.addTrack(track, localStream);
  });

  // ICE candidates event handler
  pc.onicecandidate = (event) => {
    if (event.candidate) {
      socket.emit('signal', {
        to: peerSocketId,
        signal: event.candidate
      });
    }
  };

  // Connection status handler
  pc.onconnectionstatechange = () => {
    console.log(`Connection state with ${peerName}: ${pc.connectionState}`);
    if (pc.connectionState === 'disconnected' || pc.connectionState === 'failed') {
      closePeerConnection(peerSocketId);
      updateParticipantsList();
    }
  };

  // Remote media track received
  pc.ontrack = (event) => {
    console.log(`Received remote track from ${peerName}:`, event.track.kind);
    
    // Assign stream
    if (!peerObj.stream) {
      peerObj.stream = event.streams[0] || new MediaStream();
    }
    
    if (event.track.kind === 'audio') {
      // Set up speaking audio indicator for remote streams
      setupSpeakingDetector(peerObj.stream, peerSocketId);
    }
    
    // Check if card is already built
    if (!peerObj.videoCard) {
      createRemoteVideoCard(peerSocketId, peerObj);
    } else {
      // Bind new track to existing card
      const videoEl = peerObj.videoCard.querySelector('video');
      if (videoEl && videoEl.srcObject !== peerObj.stream) {
        videoEl.srcObject = peerObj.stream;
      }
    }
  };

  // Initiate call if flagged
  if (initiateCall) {
    pc.onnegotiationneeded = async () => {
      try {
        console.log(`Negotiating connection with ${peerName}`);
        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);
        socket.emit('signal', {
          to: peerSocketId,
          signal: offer
        });
      } catch (err) {
        console.error('Error during negotiation offer creation:', err);
      }
    };
  }
}

function closePeerConnection(socketId) {
  const peer = peers[socketId];
  if (peer) {
    try {
      peer.pc.close();
    } catch (e) {}
    
    if (peer.videoCard) {
      peer.videoCard.remove();
    }
    
    delete peers[socketId];
    updateGridLayout();
  }
}

// 4. Dynamic Video Grid and Card UI creation
function createRemoteVideoCard(socketId, peerObj) {
  const card = document.createElement('div');
  card.className = 'video-card';
  card.id = `peer-card-${socketId}`;
  
  // HTML layout
  card.innerHTML = `
    <video autoplay playsinline></video>
    
    <!-- Avatar placeholder (Webcam off) -->
    <div class="video-card-avatar" style="display: ${peerObj.camActive ? 'none' : 'flex'}">
      <div class="avatar-circle">${peerObj.userName.charAt(0).toUpperCase()}</div>
    </div>
    
    <div class="video-card-overlay">
      <span class="user-name-tag">${peerObj.userName}</span>
      <div class="card-status-icons">
        <span class="status-icon-badge muted" style="display: ${peerObj.micActive ? 'none' : 'flex'}">
          <i class="material-icons">mic_off</i>
        </span>
        <span class="status-icon-badge hand-raised" style="display: none;">
          <i class="material-icons">pan_tool</i>
        </span>
      </div>
    </div>
  `;

  // Bind track to video tag
  const videoEl = card.querySelector('video');
  videoEl.srcObject = peerObj.stream;
  
  // Save reference
  peerObj.videoCard = card;
  
  // Append to grid
  videoGrid.appendChild(card);
  
  updateGridLayout();
}

function updateGridLayout() {
  // Count active video cards including local self
  const count = videoGrid.children.length;
  
  // Remove existing column classes
  videoGrid.classList.remove('cols-1', 'cols-2', 'cols-3', 'cols-4', 'cols-more');
  
  if (count <= 1) {
    videoGrid.classList.add('cols-1');
  } else if (count === 2) {
    videoGrid.classList.add('cols-2');
  } else if (count <= 4) {
    videoGrid.classList.add('cols-4');
  } else {
    videoGrid.classList.add('cols-more');
  }
}

// 5. Speaking detection logic
function setupSpeakingDetector(stream, senderId) {
  if (!audioContext) return;
  
  try {
    const audioTracks = stream.getAudioTracks();
    if (audioTracks.length === 0) return;

    // Create a new stream with only audio to analyze
    const audioOnlyStream = new MediaStream([audioTracks[0]]);
    const source = audioContext.createMediaStreamSource(audioOnlyStream);
    const analyser = audioContext.createAnalyser();
    
    analyser.fftSize = 512;
    analyser.smoothingTimeConstant = 0.5;
    source.connect(analyser);

    const bufferLength = analyser.frequencyBinCount;
    const dataArray = new Uint8Array(bufferLength);
    
    let isSpeaking = false;
    let speakingTimeout = null;

    function checkAudio() {
      // Return early if stream/connection is dead
      if (senderId !== 'local' && !peers[senderId]) return;
      if (senderId === 'local' && !isMicActive) {
        setSpeakingVisualState(senderId, false);
        return;
      }

      analyser.getByteFrequencyData(dataArray);
      
      let sum = 0;
      for (let i = 0; i < bufferLength; i++) {
        sum += dataArray[i];
      }
      const avg = sum / bufferLength;

      // Threshold level (typically 20-30 for active speech)
      if (avg > 30) {
        if (!isSpeaking) {
          isSpeaking = true;
          setSpeakingVisualState(senderId, true);
        }
        
        // Reset silence timeout
        if (speakingTimeout) clearTimeout(speakingTimeout);
        speakingTimeout = setTimeout(() => {
          isSpeaking = false;
          setSpeakingVisualState(senderId, false);
        }, 1200);
      }
      
      requestAnimationFrame(checkAudio);
    }
    
    checkAudio();
  } catch (err) {
    console.warn('Could not setup speaking detector:', err);
  }
}

function setSpeakingVisualState(senderId, speaking) {
  let card = null;
  if (senderId === 'local') {
    card = localVideoCard;
  } else {
    const peer = peers[senderId];
    if (peer) card = peer.videoCard;
  }
  
  if (card) {
    if (speaking) {
      card.classList.add('speaking');
    } else {
      card.classList.remove('speaking');
    }
  }
}

// 6. Media Toggles Controls (Mic & Cam & Hand & Screen)
function toggleRoomMic() {
  isMicActive = !isMicActive;
  const audioTracks = localStream.getAudioTracks();
  audioTracks.forEach(track => track.enabled = isMicActive);
  
  // Broadcast update
  socket.emit('toggle-media', { type: 'audio', isActive: isMicActive });
  
  // Re-establish audio context detector if unmuted
  if (isMicActive && audioContext) {
    setupSpeakingDetector(localStream, 'local');
  }

  updateLocalUIControls();
  updateParticipantsList();
}

function toggleRoomCam() {
  isCamActive = !isCamActive;
  const videoTracks = localStream.getVideoTracks();
  videoTracks.forEach(track => track.enabled = isCamActive);
  
  // Broadcast update
  socket.emit('toggle-media', { type: 'video', isActive: isCamActive });
  
  updateLocalUIControls();
  updateParticipantsList();
}

function updateLocalUIControls() {
  // Mic Button style
  if (isMicActive) {
    micBtn.classList.remove('muted');
    micBtn.querySelector('.material-icons').textContent = 'mic';
    localMicStatusBadge.style.display = 'none';
  } else {
    micBtn.classList.add('muted');
    micBtn.querySelector('.material-icons').textContent = 'mic_off';
    localMicStatusBadge.style.display = 'flex';
  }

  // Camera Button style
  if (isCamActive) {
    camBtn.classList.remove('muted');
    camBtn.querySelector('.material-icons').textContent = 'videocam';
    localAvatarPlaceholder.style.display = 'none';
    localVideo.style.display = 'block';
  } else {
    camBtn.classList.add('muted');
    camBtn.querySelector('.material-icons').textContent = 'videocam_off';
    localAvatarPlaceholder.style.display = 'flex';
    localVideo.style.display = 'none';
  }
}

// Screen Sharing Logic
async function toggleScreenShare() {
  if (!isSharingScreen) {
    try {
      screenStream = await navigator.mediaDevices.getDisplayMedia({
        video: true,
        audio: true
      });
      
      isSharingScreen = true;
      screenBtn.classList.add('active');
      
      const screenTrack = screenStream.getVideoTracks()[0];
      
      // Audit screen sharing type to prevent sharing just a tab/window to hide remote apps
      try {
        const settings = screenTrack.getSettings();
        if (settings && settings.displaySurface && settings.displaySurface !== 'monitor') {
          sendSecurityAlert('restricted-screenshare', `Shared ${settings.displaySurface} instead of Entire Screen (possible remote app concealment)`);
        }
      } catch (auditErr) {
        console.warn("Failed to audit screenshare settings:", auditErr);
      }
      
      // Replace video tracks for all peers
      Object.keys(peers).forEach(socketId => {
        const senders = peers[socketId].pc.getSenders();
        const videoSender = senders.find(s => s.track && s.track.kind === 'video');
        if (videoSender) {
          videoSender.replaceTrack(screenTrack);
        }
      });
      
      // Update local preview
      localVideo.srcObject = screenStream;
      localVideoCard.classList.remove('local'); // don't mirror screen sharing
      
      // Handle screen sharing stopped via browser bar
      screenTrack.onended = () => {
        stopScreenSharing();
      };
      
      showToast('You are presenting your screen');
    } catch (err) {
      console.error('Error starting screen share:', err);
      isSharingScreen = false;
      screenBtn.classList.remove('active');
    }
  } else {
    stopScreenSharing();
  }
}

function stopScreenSharing() {
  if (!isSharingScreen) return;
  
  isSharingScreen = false;
  screenBtn.classList.remove('active');
  
  // Stop all screen tracks
  if (screenStream) {
    screenStream.getTracks().forEach(track => track.stop());
  }
  
  // Restore local stream camera track
  const localVideoTrack = localStream.getVideoTracks()[0];
  
  Object.keys(peers).forEach(socketId => {
    const senders = peers[socketId].pc.getSenders();
    const videoSender = senders.find(s => s.track && s.track.kind === 'video');
    if (videoSender) {
      videoSender.replaceTrack(localVideoTrack);
    }
  });
  
  // Restore local preview
  localVideo.srcObject = localStream;
  localVideoCard.classList.add('local'); // mirror local webcam again
  showToast('You stopped presenting your screen');
}

// Hand Raise logic
function toggleHandRaise() {
  isHandRaised = !isHandRaised;
  
  // Broadcast
  socket.emit('toggle-hand', isHandRaised);
  
  // Local UI update
  if (isHandRaised) {
    handBtn.classList.add('active');
    localHandStatusBadge.style.display = 'flex';
  } else {
    handBtn.classList.remove('active');
    localHandStatusBadge.style.display = 'none';
  }
  
  updateParticipantsList();
}

// Leaving Call
function leaveCall() {
  // Stop all local media tracks
  if (localStream) {
    localStream.getTracks().forEach(track => track.stop());
  }
  if (screenStream) {
    screenStream.getTracks().forEach(track => track.stop());
  }
  
  // Close socket
  socket.disconnect();
  
  // Redirect
  window.location.href = '/index.html';
}

// 7. Sidebar Drawers handlers (Chat & People Panels)
function closeAllSidebars() {
  chatSidebar.classList.remove('show');
  peopleSidebar.classList.remove('show');
  chatBtn.classList.remove('active');
  peopleBtn.classList.remove('active');
}

function toggleChatSidebar() {
  const isCurrentlyOpen = chatSidebar.classList.contains('show');
  closeAllSidebars();
  
  if (!isCurrentlyOpen) {
    chatSidebar.classList.add('show');
    chatBtn.classList.add('active');
    chatBadgeDot.style.display = 'none'; // Clear notification dot
    chatInput.focus();
  }
}

function togglePeopleSidebar() {
  const isCurrentlyOpen = peopleSidebar.classList.contains('show');
  closeAllSidebars();
  
  if (!isCurrentlyOpen) {
    peopleSidebar.classList.add('show');
    peopleBtn.classList.add('active');
  }
}

// Copy joining information
function copyMeetingLink() {
  const link = `${window.location.origin}/${roomCode}`;
  navigator.clipboard.writeText(link).then(() => {
    showToast('Meeting link copied to clipboard!');
  });
}

// Chat Send & Receive logic
function sendChatMessage() {
  const text = chatInput.value.trim();
  if (text.length === 0) return;
  
  socket.emit('chat-message', {
    senderName: userName,
    text
  });
  
  chatInput.value = '';
  chatInput.style.height = 'auto'; // reset textarea height
}

socket.on('chat-message', (msg) => {
  const isSelf = msg.senderId === userId;
  
  const msgEl = document.createElement('div');
  msgEl.className = `chat-message ${isSelf ? 'self' : ''}`;
  
  msgEl.innerHTML = `
    <div class="message-header">
      <span class="message-sender">${isSelf ? 'You' : msg.senderName}</span>
      <span class="message-time">${msg.time}</span>
    </div>
    <div class="message-text">${escapeHtml(msg.text)}</div>
  `;
  
  chatMessagesContainer.appendChild(msgEl);
  chatMessagesContainer.scrollTop = chatMessagesContainer.scrollHeight;
  
  // Notify if chat drawer is closed
  if (!chatSidebar.classList.contains('show') && !isSelf) {
    chatBadgeDot.style.display = 'block';
    showToast(`New message from ${msg.senderName}`);
  }
});

// Participants list rendering
function updateParticipantsList() {
  participantsList.innerHTML = '';
  
  // Self entry
  const selfItem = document.createElement('div');
  selfItem.className = 'participant-item';
  selfItem.innerHTML = `
    <div class="participant-info">
      <div class="participant-avatar" style="background-color: var(--accent-blue); color: white;">
        ${userName.charAt(0).toUpperCase()}
      </div>
      <span class="participant-name">${userName} (You)</span>
    </div>
    <div class="participant-status">
      ${isHandRaised ? '<i class="material-icons hand-raised">pan_tool</i>' : ''}
      <i class="material-icons ${isMicActive ? '' : 'muted'}">${isMicActive ? 'mic' : 'mic_off'}</i>
      <i class="material-icons">${isCamActive ? 'videocam' : 'videocam_off'}</i>
    </div>
  `;
  participantsList.appendChild(selfItem);
  
  // Remote peers entries
  Object.keys(peers).forEach(socketId => {
    const peer = peers[socketId];
    const infractionCount = peer.infractions ? peer.infractions.length : 0;
    const warningBadge = infractionCount > 0 
      ? `<span class="status-icon-badge warning" style="background-color: var(--accent-red); color: white; display: flex;" title="Latest infraction: ${peer.infractions[infractionCount-1].detail} (${peer.infractions[infractionCount-1].time})"><i class="material-icons" style="font-size:12px;">warning</i></span>` 
      : '';
    
    const peerItem = document.createElement('div');
    peerItem.className = 'participant-item';
    peerItem.innerHTML = `
      <div class="participant-info">
        <div class="participant-avatar">
          ${peer.userName.charAt(0).toUpperCase()}
        </div>
        <span class="participant-name">${peer.userName}</span>
      </div>
      <div class="participant-status">
        ${warningBadge}
        ${peer.handRaised ? '<i class="material-icons hand-raised">pan_tool</i>' : ''}
        <i class="material-icons ${peer.micActive ? '' : 'muted'}">${peer.micActive ? 'mic' : 'mic_off'}</i>
        <i class="material-icons">${peer.camActive ? 'videocam' : 'videocam_off'}</i>
      </div>
    `;
    participantsList.appendChild(peerItem);
  });
}

// 8. Utility functions
function escapeHtml(str) {
  const div = document.createElement('div');
  div.appendChild(document.createTextNode(str));
  return div.innerHTML;
}

function showToast(message, isWarning = false) {
  const container = document.getElementById('toast-container');
  const toast = document.createElement('div');
  toast.className = `toast-notification ${isWarning ? 'warning-toast' : ''}`;
  
  if (isWarning) {
    toast.style.borderLeft = '4px solid var(--accent-red)';
    toast.style.backgroundColor = '#2d1919'; // Reddish dark theme background
  }
  
  toast.innerHTML = `
    <i class="material-icons" style="color: ${isWarning ? 'var(--accent-red)' : 'var(--accent-blue)'}">${isWarning ? 'warning' : 'info'}</i>
    <span>${message}</span>
  `;
  
  container.appendChild(toast);
  
  // Remove after 6 seconds for warnings, 4 for info
  const duration = isWarning ? 6000 : 4000;
  setTimeout(() => {
    toast.style.animation = 'fadeOutLeft 0.3s cubic-bezier(0.4, 0, 0.2, 1) forwards';
    toast.addEventListener('animationend', () => {
      toast.remove();
    });
  }, duration);
}

function playChime() {
  try {
    const audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    
    osc.type = 'sine';
    osc.frequency.setValueAtTime(523.25, audioCtx.currentTime); // C5
    osc.frequency.setValueAtTime(659.25, audioCtx.currentTime + 0.1); // E5
    
    gain.gain.setValueAtTime(0.1, audioCtx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + 0.5);
    
    osc.connect(gain);
    gain.connect(audioCtx.destination);
    
    osc.start();
    osc.stop(audioCtx.currentTime + 0.5);
  } catch (e) {}
}

function playWarningBeep() {
  try {
    const audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    
    // First beep
    const osc1 = audioCtx.createOscillator();
    const gain1 = audioCtx.createGain();
    osc1.type = 'sawtooth';
    osc1.frequency.setValueAtTime(160, audioCtx.currentTime);
    gain1.gain.setValueAtTime(0.12, audioCtx.currentTime);
    gain1.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + 0.15);
    osc1.connect(gain1);
    gain1.connect(audioCtx.destination);
    osc1.start();
    osc1.stop(audioCtx.currentTime + 0.15);
    
    // Second beep (slightly delayed)
    setTimeout(() => {
      const osc2 = audioCtx.createOscillator();
      const gain2 = audioCtx.createGain();
      osc2.type = 'sawtooth';
      osc2.frequency.setValueAtTime(160, audioCtx.currentTime);
      gain2.gain.setValueAtTime(0.12, audioCtx.currentTime);
      gain2.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + 0.15);
      osc2.connect(gain2);
      gain2.connect(audioCtx.destination);
      osc2.start();
      osc2.stop(audioCtx.currentTime + 0.15);
    }, 200);
  } catch (e) {}
}

// Real-time time display in bottom left
function updateRoomTime() {
  const timeDisplay = document.getElementById('room-time-display');
  const now = new Date();
  timeDisplay.textContent = now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: true });
}
setInterval(updateRoomTime, 1000);
updateRoomTime();

// 9. Proctoring & Security Heuristics engine
let tabAlertTimeout = null;
let lastAlertTime = 0;

function sendSecurityAlert(type, detail) {
  // Throttle alerts of the same type to once every 3 seconds to avoid spamming
  const now = Date.now();
  if (now - lastAlertTime < 3000 && type === 'tab-blur') return;
  lastAlertTime = now;

  console.warn(`[Proctor Alert] Emitted: ${type} - ${detail}`);
  if (socket && socket.connected) {
    socket.emit('security-alert', { type, detail });
  }
}

function initProctoringChecks() {
  console.log("Initializing Proctoring Checks...");

  // A. Detect Window Blur / Tab Switching
  window.addEventListener('blur', () => {
    // Small delay to prevent false positives during hardware permissions prompt
    tabAlertTimeout = setTimeout(() => {
      sendSecurityAlert('tab-blur', 'Switched tabs or clicked off the meeting screen');
    }, 1000);
  });

  window.addEventListener('focus', () => {
    if (tabAlertTimeout) clearTimeout(tabAlertTimeout);
    sendSecurityAlert('tab-focus', 'Returned to the meeting screen');
  });

  // B. Detect Copy / Cut / Paste (Often used with AI assistants or search engines)
  document.addEventListener('copy', () => {
    sendSecurityAlert('copy-attempt', 'Attempted to copy content from the page');
  });
  
  document.addEventListener('paste', () => {
    sendSecurityAlert('paste-attempt', 'Attempted to paste content into the page');
  });

  // C. GPU Remote / Virtual RDP Adapter audit
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl') || canvas.getContext('experimental-webgl');
    if (gl) {
      const debugInfo = gl.getExtension('WEBGL_debug_renderer_info');
      if (debugInfo) {
        const renderer = gl.getParameter(debugInfo.UNMASKED_RENDERER_WEBGL) || "";
        const vendor = gl.getParameter(gl.VENDOR) || "";
        console.log("System WebGL GPU Renderer:", renderer, "| Vendor:", vendor);
        
        // Expanded to explicitly target AnyDesk, UltraViewer, TeamViewer, RemotePC, Citrix, VNC, RDP, SwiftShader, VMs
        const isVirtualGPU = /basic render|virtualbox|citrix|vmware|swiftshader|software|remote|rdp|vbox|parallels|qemu|llvmpipe|microsoft remote|adshadow|ultraviewer|anydesk|teamviewer|remotepc/i.test(renderer) || 
                             /swiftshader|vmware|oracle|citrix|virtualbox|parallels/i.test(vendor.toLowerCase());
        
        if (isVirtualGPU) {
          setTimeout(() => {
            sendSecurityAlert('virtual-gpu', `Virtual/Remote Display Driver active (GPU: ${renderer})`);
          }, 3000); // delay slightly to let socket connect
        }
      }
    }
  } catch (e) {
    console.warn("Failed GPU hardware audit:", e);
  }

  // D. Audio/Video Devices Virtual/Remote Driver audit
  async function auditMediaDevices() {
    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      devices.forEach(device => {
        const label = device.label.toLowerCase();
        // Sniff for virtual/redirection keywords specifically used by AnyDesk, UltraViewer, TeamViewer, RemotePC, RDP, Chrome Remote Desktop
        const isVirtual = /virtual|cable|obs|vb-audio|voicemeeter|manycam|remotebuild|rdp|anydesk|ultraviewer|teamviewer|remotepc|logmein|gotomypc|spiceworks|splashtop|mirror|e2esoft|splitcam|camo|droidcam|ivcam|epoccam|chromecast|remote/i.test(label);
        if (isVirtual && label.length > 0) {
          sendSecurityAlert('virtual-device', `Virtual/Redirected device active: ${device.label} (${device.kind})`);
        }
      });
    } catch (err) {
      console.warn("Failed media devices audit:", err);
    }
  }

  // Run initial audit after 4 seconds
  setTimeout(auditMediaDevices, 4000);
  
  // Listen for hot-plugs (e.g. starting OBS Virtual Camera mid-meeting)
  navigator.mediaDevices.addEventListener('devicechange', () => {
    setTimeout(auditMediaDevices, 1000);
  });

  // E. Auditing Refresh Rate (Low FPS throttle typical of remote software / RDP sessions)
  let frameTimes = [];
  let lastFrameTime = performance.now();
  let fpsAlertTriggered = false;
  window.lowFPSCount = 0;
  
  function checkFPS(now) {
    if (!document.hasFocus()) {
      // Ignore background tabs which browsers throttle natively
      lastFrameTime = now;
      requestAnimationFrame(checkFPS);
      return;
    }
    
    const delta = now - lastFrameTime;
    lastFrameTime = now;
    
    // Ignore frame-skips due to tab activation/loading (unusually large deltas)
    if (delta < 200) {
      frameTimes.push(delta);
      if (frameTimes.length > 100) {
        frameTimes.shift();
      }
    }
    
    if (frameTimes.length >= 90) {
      const avgDelta = frameTimes.reduce((a, b) => a + b, 0) / frameTimes.length;
      const fps = 1000 / avgDelta;
      
      // Remote viewing tools (AnyDesk, UltraViewer, TeamViewer, RDP) typically compress/throttle feed to <= 30fps.
      if (fps < 32 && !fpsAlertTriggered) {
        window.lowFPSCount = (window.lowFPSCount || 0) + 1;
        // Require low FPS to persist for ~6-8 seconds to avoid alert on transient lag spikes
        if (window.lowFPSCount > 5) {
          sendSecurityAlert('low-fps-remote', `Capped screen refresh rate detected (~${Math.round(fps)} FPS) - Possible Remote Connection or virtual driver active`);
          fpsAlertTriggered = true;
        }
      } else {
        window.lowFPSCount = 0;
      }
    }
    requestAnimationFrame(checkFPS);
  }
  requestAnimationFrame(checkFPS);

  // F. Synthetic Pointer Injection (Mouse Warp Check)
  // Remote desktop software relays coordinates and warps the cursor instantly across huge distances.
  let lastMouseX = null;
  let lastMouseY = null;
  let lastMouseTime = null;
  let isMouseInside = false;

  window.addEventListener('mouseenter', () => {
    isMouseInside = true;
    lastMouseX = null;
    lastMouseY = null;
  });

  window.addEventListener('mouseleave', () => {
    isMouseInside = false;
    lastMouseX = null;
    lastMouseY = null;
  });

  window.addEventListener('mousemove', (e) => {
    const now = performance.now();
    
    if (lastMouseX !== null && lastMouseY !== null && lastMouseTime !== null && isMouseInside) {
      const dx = e.clientX - lastMouseX;
      const dy = e.clientY - lastMouseY;
      const distance = Math.sqrt(dx * dx + dy * dy);
      const dt = now - lastMouseTime;
      
      // If mouse jumped more than 350px in less than 15ms inside the page, it represents abnormal warping
      if (distance > 350 && dt < 15) {
        sendSecurityAlert('synthetic-input', `Abnormal cursor movement: instant warp of ${Math.round(distance)}px in ${Math.round(dt)}ms (possible remote controller input)`);
      }
    }
    
    lastMouseX = e.clientX;
    lastMouseY = e.clientY;
    lastMouseTime = now;
  });
}

// Event listeners attachment
micBtn.addEventListener('click', toggleRoomMic);
camBtn.addEventListener('click', toggleRoomCam);
screenBtn.addEventListener('click', toggleScreenShare);
handBtn.addEventListener('click', toggleHandRaise);
leaveBtn.addEventListener('click', leaveCall);

chatBtn.addEventListener('click', toggleChatSidebar);
peopleBtn.addEventListener('click', togglePeopleSidebar);
infoBtn.addEventListener('click', copyMeetingLink);
btnCopyCodeBadge = document.getElementById('btn-copy-code-badge');
btnCopyCodeBadge.addEventListener('click', copyMeetingLink);

chatCloseBtn.addEventListener('click', closeAllSidebars);
peopleCloseBtn.addEventListener('click', closeAllSidebars);

chatSendBtn.addEventListener('click', sendChatMessage);
chatInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault();
    sendChatMessage();
  }
});

// Auto grow text area height for chat
chatInput.addEventListener('input', () => {
  chatInput.style.height = 'auto';
  chatInput.style.height = Math.min(100, chatInput.scrollHeight) + 'px';
});

// Initialize on DOM load
window.addEventListener('DOMContentLoaded', () => {
  initLocalMedia();
  initProctoringChecks();
});

window.addEventListener('beforeunload', () => {
  if (localStream) {
    localStream.getTracks().forEach(track => track.stop());
  }
  if (screenStream) {
    screenStream.getTracks().forEach(track => track.stop());
  }
});
