// Collaborative Whiteboard Engine
const whiteboardPanel = document.getElementById('whiteboard-panel');
const whiteboardCanvas = document.getElementById('whiteboard-canvas');
const ctx = whiteboardCanvas.getContext('2d');

const btnToggleWhiteboard = document.getElementById('btn-room-whiteboard');
const btnCloseWhiteboard = document.getElementById('btn-close-whiteboard');
const btnClearBoard = document.getElementById('btn-clear-board');
const colorButtons = document.querySelectorAll('.color-btn');

// State
let isDrawing = false;
let lastX = 0;
let lastY = 0;
let currentColor = '#000000';
let currentLineWidth = 3;

// Initialize canvas coordinates (fixed resolution for scaling)
const VIRTUAL_WIDTH = 1920;
const VIRTUAL_HEIGHT = 1080;

function setupCanvas() {
  // Set the internal resolution of the canvas
  whiteboardCanvas.width = VIRTUAL_WIDTH;
  whiteboardCanvas.height = VIRTUAL_HEIGHT;
  
  // Set drawing options
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = currentColor;
  ctx.lineWidth = currentLineWidth;
}

// Open / Close Whiteboard Panel
btnToggleWhiteboard.addEventListener('click', () => {
  const isOpen = whiteboardPanel.classList.contains('show');
  
  if (isOpen) {
    whiteboardPanel.classList.remove('show');
    btnToggleWhiteboard.classList.remove('active');
  } else {
    whiteboardPanel.classList.add('show');
    btnToggleWhiteboard.classList.add('active');
    setupCanvas();
  }
});

btnCloseWhiteboard.addEventListener('click', () => {
  whiteboardPanel.classList.remove('show');
  btnToggleWhiteboard.classList.remove('active');
});

// Color picking
colorButtons.forEach(btn => {
  btn.addEventListener('click', (e) => {
    colorButtons.forEach(b => b.classList.remove('selected'));
    btn.classList.add('selected');
    currentColor = btn.getAttribute('data-color');
    ctx.strokeStyle = currentColor;
  });
});

// Convert client mouse coordinates to virtual (1920x1080) coordinates
function getVirtualCoords(e) {
  const rect = whiteboardCanvas.getBoundingClientRect();
  
  // Get client relative coordinates
  let clientX, clientY;
  
  if (e.touches && e.touches.length > 0) {
    clientX = e.touches[0].clientX - rect.left;
    clientY = e.touches[0].clientY - rect.top;
  } else {
    clientX = e.clientX - rect.left;
    clientY = e.clientY - rect.top;
  }
  
  // Scale to virtual dimensions
  const virtX = (clientX / rect.width) * VIRTUAL_WIDTH;
  const virtY = (clientY / rect.height) * VIRTUAL_HEIGHT;
  
  return { x: virtX, y: virtY };
}

// Drawing Actions
function startDrawing(e) {
  isDrawing = true;
  const coords = getVirtualCoords(e);
  lastX = coords.x;
  lastY = coords.y;
}

function draw(e) {
  if (!isDrawing) return;
  e.preventDefault(); // prevent touch scrolling
  
  const coords = getVirtualCoords(e);
  const x = coords.x;
  const y = coords.y;
  
  // Draw locally
  drawSegment(lastX, lastY, x, y, currentColor, currentLineWidth);
  
  // Send coordinates as percentages to be viewport-independent
  if (typeof socket !== 'undefined' && socket.connected) {
    socket.emit('draw-line', {
      x0: lastX / VIRTUAL_WIDTH,
      y0: lastY / VIRTUAL_HEIGHT,
      x1: x / VIRTUAL_WIDTH,
      y1: y / VIRTUAL_HEIGHT,
      color: currentColor,
      width: currentLineWidth
    });
  }
  
  lastX = x;
  lastY = y;
}

function stopDrawing() {
  isDrawing = false;
}

// Draw a line segment on canvas
function drawSegment(x0, y0, x1, y1, color, width) {
  ctx.beginPath();
  ctx.moveTo(x0, y0);
  ctx.lineTo(x1, y1);
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.stroke();
  ctx.closePath();
}

// Clear Board
btnClearBoard.addEventListener('click', () => {
  clearCanvasLocal();
  
  if (typeof socket !== 'undefined' && socket.connected) {
    socket.emit('clear-whiteboard');
  }
});

function clearCanvasLocal() {
  ctx.clearRect(0, 0, VIRTUAL_WIDTH, VIRTUAL_HEIGHT);
}

// Event Listeners for Canvas
whiteboardCanvas.addEventListener('mousedown', startDrawing);
whiteboardCanvas.addEventListener('mousemove', draw);
whiteboardCanvas.addEventListener('mouseup', stopDrawing);
whiteboardCanvas.addEventListener('mouseout', stopDrawing);

// Touch support for mobiles/tablets
whiteboardCanvas.addEventListener('touchstart', startDrawing);
whiteboardCanvas.addEventListener('touchmove', draw);
whiteboardCanvas.addEventListener('touchend', stopDrawing);

// Socket Listeners (will be mapped automatically if room.js loads later, or manually set here)
window.addEventListener('DOMContentLoaded', () => {
  setupCanvas();
  
  // If socket is already defined
  if (typeof socket !== 'undefined') {
    setupSocketWhiteboardListeners();
  }
});

// Function to attach socket events once socket is ready (called by room.js)
function setupSocketWhiteboardListeners() {
  socket.on('draw-line', ({ x0, y0, x1, y1, color, width }) => {
    // Map percentage coordinates back to local virtual size
    const startX = x0 * VIRTUAL_WIDTH;
    const startY = y0 * VIRTUAL_HEIGHT;
    const endX = x1 * VIRTUAL_WIDTH;
    const endY = y1 * VIRTUAL_HEIGHT;
    
    drawSegment(startX, startY, endX, endY, color, width);
  });
  
  socket.on('clear-whiteboard', () => {
    clearCanvasLocal();
  });
}
