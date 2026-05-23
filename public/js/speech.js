// Speech Recognition Captions Engine
const btnToggleCaptions = document.getElementById('btn-room-captions');
const captionOverlay = document.getElementById('caption-overlay');

// State
let isCaptionsActive = false;
let recognition = null;

function initSpeechRecognition() {
  const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  
  if (!SpeechRecognition) {
    console.warn('Speech Recognition API not supported in this browser.');
    return false;
  }
  
  recognition = new SpeechRecognition();
  recognition.continuous = true;
  recognition.interimResults = true;
  recognition.lang = 'en-US';
  
  recognition.onstart = () => {
    console.log('Speech recognition started');
  };
  
  recognition.onerror = (event) => {
    console.error('Speech recognition error:', event.error);
    if (event.error === 'not-allowed') {
      isCaptionsActive = false;
      updateCaptionsUI();
      showToast('Speech recognition permission denied.');
    }
  };
  
  recognition.onend = () => {
    console.log('Speech recognition ended');
    // If user didn't turn it off, automatically restart it for continuous captions
    if (isCaptionsActive) {
      try {
        recognition.start();
      } catch (e) {
        console.warn('Speech recognition restart failed:', e);
      }
    }
  };
  
  recognition.onresult = (event) => {
    let finalTranscript = '';
    let interimTranscript = '';
    
    for (let i = event.resultIndex; i < event.results.length; ++i) {
      if (event.results[i].isFinal) {
        finalTranscript += event.results[i][0].transcript;
      } else {
        interimTranscript += event.results[i][0].transcript;
      }
    }
    
    const activeTranscript = finalTranscript || interimTranscript;
    
    if (activeTranscript.trim().length > 0) {
      // Display locally
      renderCaptionLine('You', activeTranscript);
      
      // Broadcast to other peers
      if (typeof socket !== 'undefined' && socket.connected) {
        socket.emit('speech-transcription', activeTranscript);
      }
    }
  };
  
  return true;
}

// Render captions in overlay
let captionTimeout = null;
function renderCaptionLine(speaker, text) {
  captionOverlay.innerHTML = `
    <div class="caption-line">
      <span class="caption-speaker">${speaker}:</span>
      <span>${escapeHtml(text)}</span>
    </div>
  `;
  
  captionOverlay.classList.add('show');
  
  // Clear after 4 seconds of silence
  if (captionTimeout) clearTimeout(captionTimeout);
  captionTimeout = setTimeout(() => {
    captionOverlay.classList.remove('show');
  }, 4000);
}

// Toggle captions
btnToggleCaptions.addEventListener('click', () => {
  if (!recognition) {
    const supported = initSpeechRecognition();
    if (!supported) {
      showToast('Live captions are not supported in this browser (Use Chrome or Edge).');
      return;
    }
  }
  
  isCaptionsActive = !isCaptionsActive;
  updateCaptionsUI();
  
  if (isCaptionsActive) {
    try {
      recognition.start();
      showToast('Captions turned on');
    } catch (e) {
      console.error(e);
    }
  } else {
    try {
      recognition.stop();
      captionOverlay.classList.remove('show');
      showToast('Captions turned off');
    } catch (e) {
      console.error(e);
    }
  }
});

function updateCaptionsUI() {
  if (isCaptionsActive) {
    btnToggleCaptions.classList.add('active');
  } else {
    btnToggleCaptions.classList.remove('active');
  }
}

// Socket Listeners setup (called by room.js)
function setupSocketSpeechListeners() {
  socket.on('speech-transcription', ({ senderName, text }) => {
    renderCaptionLine(senderName, text);
  });
}
