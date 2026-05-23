// Clock display logic
function updateClock() {
  const clockElement = document.getElementById('clock-display');
  const now = new Date();
  
  // Format: 12:30 PM • Sat, May 23
  const timeOptions = { hour: '2-digit', minute: '2-digit', hour12: true };
  const dateOptions = { weekday: 'short', month: 'short', day: 'numeric' };
  
  const timeString = now.toLocaleTimeString([], timeOptions);
  const dateString = now.toLocaleDateString([], dateOptions);
  
  clockElement.textContent = `${timeString} • ${dateString}`;
}

setInterval(updateClock, 1000);
updateClock();

// New Meeting Dropdown logic
const newMeetingBtn = document.getElementById('btn-new-meeting');
const dropdownMenu = document.getElementById('meeting-dropdown-menu');

newMeetingBtn.addEventListener('click', (e) => {
  e.stopPropagation();
  dropdownMenu.classList.toggle('show');
});

document.addEventListener('click', () => {
  dropdownMenu.classList.remove('show');
});

// Dropdown item actions
const startInstantBtn = document.getElementById('btn-start-instant');
const createLaterBtn = document.getElementById('btn-create-later');

startInstantBtn.addEventListener('click', () => {
  window.location.href = '/new-meeting';
});

// Generate local random room code (matching server pattern) for later
function localGenerateRoomCode() {
  const chars = 'abcdefghijklmnopqrstuvwxyz';
  const part1 = Array.from({ length: 3 }, () => chars[Math.floor(Math.random() * chars.length)]).join('');
  const part2 = Array.from({ length: 4 }, () => chars[Math.floor(Math.random() * chars.length)]).join('');
  const part3 = Array.from({ length: 3 }, () => chars[Math.floor(Math.random() * chars.length)]).join('');
  return `${part1}-${part2}-${part3}`;
}

const linkDialog = document.getElementById('link-dialog');
const createdLinkText = document.getElementById('created-link-text');
const copyLinkBtn = document.getElementById('btn-copy-link');
const closeDialogBtn = document.getElementById('btn-close-dialog');

createLaterBtn.addEventListener('click', () => {
  const roomCode = localGenerateRoomCode();
  const fullLink = `${window.location.origin}/${roomCode}`;
  
  createdLinkText.textContent = fullLink;
  linkDialog.style.display = 'flex';
});

closeDialogBtn.addEventListener('click', () => {
  linkDialog.style.display = 'none';
});

copyLinkBtn.addEventListener('click', () => {
  const link = createdLinkText.textContent;
  navigator.clipboard.writeText(link).then(() => {
    const icon = copyLinkBtn.querySelector('.material-icons');
    icon.textContent = 'done';
    setTimeout(() => {
      icon.textContent = 'content_copy';
    }, 2000);
  });
});

// Room code input and Join logic
const roomInput = document.getElementById('room-code-input');
const joinBtn = document.getElementById('btn-join-meeting');

roomInput.addEventListener('input', () => {
  const val = roomInput.value.trim();
  joinBtn.disabled = val.length === 0;
});

function parseRoomCode(inputStr) {
  // Regex to match a room code: abc-defg-hij
  const codeRegex = /[a-z]{3}-[a-z]{4}-[a-z]{3}/i;
  const match = inputStr.match(codeRegex);
  
  if (match) {
    return match[0].toLowerCase();
  }
  
  // If not a full match but a 10 letter string without dashes, format it
  const cleanStr = inputStr.replace(/[^a-z]/ig, '').toLowerCase();
  if (cleanStr.length === 10) {
    return `${cleanStr.substring(0, 3)}-${cleanStr.substring(3, 7)}-${cleanStr.substring(7, 10)}`;
  }
  
  // Fallback to whatever they entered, sanitized
  return inputStr.replace(/[^a-z0-9-]/ig, '').toLowerCase();
}

joinBtn.addEventListener('click', () => {
  const rawInput = roomInput.value.trim();
  const roomCode = parseRoomCode(rawInput);
  if (roomCode) {
    window.location.href = `/lobby.html?room=${roomCode}`;
  }
});

roomInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && !joinBtn.disabled) {
    joinBtn.click();
  }
});

// Carousel Slideshow logic
const slides = document.querySelectorAll('.slide');
const dots = document.querySelectorAll('.dot');
let currentSlide = 0;
let slideInterval;

function showSlide(index) {
  slides[currentSlide].classList.remove('active');
  dots[currentSlide].classList.remove('active');
  
  currentSlide = (index + slides.length) % slides.length;
  
  slides[currentSlide].classList.add('active');
  dots[currentSlide].classList.add('active');
}

function nextSlide() {
  showSlide(currentSlide + 1);
}

function startSlideShow() {
  slideInterval = setInterval(nextSlide, 4000);
}

function stopSlideShow() {
  clearInterval(slideInterval);
}

// Click on dots
dots.forEach((dot, index) => {
  dot.addEventListener('click', () => {
    stopSlideShow();
    showSlide(index);
    startSlideShow();
  });
});

startSlideShow();
// Pause slide show if tab is inactive
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    stopSlideShow();
  } else {
    startSlideShow();
  }
});
