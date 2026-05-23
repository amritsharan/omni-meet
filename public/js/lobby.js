// Parse room query parameter
const urlParams = new URLSearchParams(window.location.search);
const roomCode = urlParams.get('room');

if (!roomCode) {
  // Redirect to landing if no room code is provided
  window.location.href = '/index.html';
}

// Display room code in header
document.getElementById('room-code-display').textContent = roomCode;

// UI Elements
const videoEl = document.getElementById('preview-video');
const placeholderEl = document.getElementById('preview-placeholder');
const avatarEl = document.getElementById('preview-avatar');
const nicknameInput = document.getElementById('nickname-input');
const joinBtn = document.getElementById('btn-join-now');
const toggleMicBtn = document.getElementById('btn-toggle-mic');
const toggleCamBtn = document.getElementById('btn-toggle-cam');
const micIcon = document.getElementById('mic-icon');
const camIcon = document.getElementById('cam-icon');
const volumeIndicator = document.getElementById('volume-indicator');
const volumeIcon = document.getElementById('volume-icon');

// State
let localStream = null;
let isMicActive = true;
let isCamActive = true;
let audioContext = null;
let analyser = null;
let microphone = null;
let javascriptNode = null;
let animationFrameId = null;

// Request user media (Camera + Mic)
async function initDevices() {
  try {
    localStream = await navigator.mediaDevices.getUserMedia({
      video: {
        width: { ideal: 1280 },
        height: { ideal: 720 },
        facingMode: 'user'
      },
      audio: true
    });
    
    // Bind stream to video preview
    videoEl.srcObject = localStream;
    
    // Initialize audio analyzer for volume meter
    initAudioMeter(localStream);
    
    document.getElementById('permission-info').style.color = 'var(--accent-green)';
    document.getElementById('permission-info').textContent = 'Camera and microphone connected successfully.';
  } catch (err) {
    console.error('Error accessing media devices:', err);
    
    // Show placeholder, disable webcam
    isCamActive = false;
    isMicActive = false;
    updateCamUI();
    updateMicUI();
    
    document.getElementById('permission-info').style.color = 'var(--accent-red)';
    document.getElementById('permission-info').textContent = 'Could not access camera or microphone. Please check permissions in your browser address bar.';
  }
}

// Initialize Web Audio API analyzer
function initAudioMeter(stream) {
  try {
    const audioTracks = stream.getAudioTracks();
    if (audioTracks.length === 0) return;

    window.AudioContext = window.AudioContext || window.webkitAudioContext;
    audioContext = new AudioContext();
    analyser = audioContext.createAnalyser();
    microphone = audioContext.createMediaStreamSource(stream);
    
    analyser.fftSize = 256;
    analyser.smoothingTimeConstant = 0.8;
    
    microphone.connect(analyser);
    
    const bufferLength = analyser.frequencyBinCount;
    const dataArray = new Uint8Array(bufferLength);
    
    function drawVolume() {
      if (!isMicActive || !analyser) {
        volumeIndicator.style.width = '0%';
        animationFrameId = requestAnimationFrame(drawVolume);
        return;
      }
      
      analyser.getByteFrequencyData(dataArray);
      
      // Calculate average volume
      let values = 0;
      for (let i = 0; i < bufferLength; i++) {
        values += dataArray[i];
      }
      const average = values / bufferLength;
      
      // Map average (0 - ~120) to percentage (0 - 100)
      const percentage = Math.min(100, Math.floor((average / 100) * 100));
      volumeIndicator.style.width = `${percentage}%`;
      
      animationFrameId = requestAnimationFrame(drawVolume);
    }
    
    drawVolume();
  } catch (e) {
    console.error('AudioContext error:', e);
  }
}

// Toggle Mic
function toggleMic() {
  if (!localStream) return;
  
  isMicActive = !isMicActive;
  const audioTracks = localStream.getAudioTracks();
  audioTracks.forEach(track => {
    track.enabled = isMicActive;
  });
  
  updateMicUI();
}

function updateMicUI() {
  if (isMicActive) {
    toggleMicBtn.classList.remove('muted');
    micIcon.textContent = 'mic';
    volumeIcon.textContent = 'mic';
    volumeIcon.style.color = 'var(--text-secondary)';
  } else {
    toggleMicBtn.classList.add('muted');
    micIcon.textContent = 'mic_off';
    volumeIcon.textContent = 'mic_off';
    volumeIcon.style.color = 'var(--accent-red)';
    volumeIndicator.style.width = '0%';
  }
}

// Toggle Cam
function toggleCam() {
  if (!localStream) return;
  
  isCamActive = !isCamActive;
  const videoTracks = localStream.getVideoTracks();
  videoTracks.forEach(track => {
    track.enabled = isCamActive;
  });
  
  updateCamUI();
}

function updateCamUI() {
  if (isCamActive) {
    toggleCamBtn.classList.remove('muted');
    camIcon.textContent = 'videocam';
    placeholderEl.style.display = 'none';
    videoEl.style.display = 'block';
  } else {
    toggleCamBtn.classList.add('muted');
    camIcon.textContent = 'videocam_off';
    placeholderEl.style.display = 'flex';
    videoEl.style.display = 'none';
  }
}

// Event Listeners for device buttons
toggleMicBtn.addEventListener('click', toggleMic);
toggleCamBtn.addEventListener('click', toggleCam);

// Nickname Input Handlers
nicknameInput.addEventListener('input', () => {
  const name = nicknameInput.value.trim();
  
  // Enable join button if name is entered
  joinBtn.disabled = name.length === 0;
  
  // Update avatar display letter
  if (name.length > 0) {
    avatarEl.textContent = name.charAt(0).toUpperCase();
  } else {
    avatarEl.textContent = 'U';
  }
});

// Join Meeting Button Action
joinBtn.addEventListener('click', () => {
  const name = nicknameInput.value.trim();
  if (!name) return;
  
  // Store details in sessionStorage
  sessionStorage.setItem('meet_userName', name);
  sessionStorage.setItem('meet_micActive', isMicActive ? 'true' : 'false');
  sessionStorage.setItem('meet_camActive', isCamActive ? 'true' : 'false');
  
  // CRITICAL: Stop the stream tracks in the lobby so they are released
  // and can be acquired by the room page immediately!
  stopStream();
  
  // Redirect to room page
  window.location.href = `/room.html?room=${roomCode}`;
});

function stopStream() {
  if (animationFrameId) {
    cancelAnimationFrame(animationFrameId);
  }
  if (localStream) {
    localStream.getTracks().forEach(track => track.stop());
  }
  if (audioContext) {
    audioContext.close();
  }
}

// Initialize device stream on load
window.addEventListener('DOMContentLoaded', initDevices);
window.addEventListener('beforeunload', stopStream);
