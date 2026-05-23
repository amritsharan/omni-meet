const express = require('express');
const http = require('http');
const socketIo = require('socket.io');
const path = require('path');

const app = express();
const server = http.createServer(app);
const io = socketIo(server, {
  cors: {
    origin: '*',
    methods: ['GET', 'POST']
  }
});

const PORT = process.env.PORT || 3000;

// Serve static files from the 'public' directory
app.use(express.static(path.join(__dirname, 'public')));

// Generate a Google Meet style room code (e.g., abc-defg-hij)
function generateRoomCode() {
  const chars = 'abcdefghijklmnopqrstuvwxyz';
  const part1 = Array.from({ length: 3 }, () => chars[Math.floor(Math.random() * chars.length)]).join('');
  const part2 = Array.from({ length: 4 }, () => chars[Math.floor(Math.random() * chars.length)]).join('');
  const part3 = Array.from({ length: 3 }, () => chars[Math.floor(Math.random() * chars.length)]).join('');
  return `${part1}-${part2}-${part3}`;
}

// Redirect to generate a new meeting
app.get('/new-meeting', (req, res) => {
  const roomCode = generateRoomCode();
  res.redirect(`/lobby.html?room=${roomCode}`);
});

// Route for direct room link (e.g., /abc-defg-hij)
app.get('/:room([a-z]{3}-[a-z]{4}-[a-z]{3})', (req, res) => {
  const roomCode = req.params.room;
  res.redirect(`/lobby.html?room=${roomCode}`);
});

// Track users in rooms
// Structure: { roomCode: [ { socketId, userId, userName, micActive, camActive, handRaised } ] }
const roomUsers = {};

io.on('connection', (socket) => {
  console.log(`Socket connected: ${socket.id}`);

  // Handle user joining a room
  socket.on('join-room', ({ roomCode, userId, userName, micActive, camActive }) => {
    socket.join(roomCode);
    
    const user = {
      socketId: socket.id,
      userId,
      userName,
      micActive: !!micActive,
      camActive: !!camActive,
      handRaised: false
    };

    if (!roomUsers[roomCode]) {
      roomUsers[roomCode] = [];
    }
    
    // Add user to the tracker
    roomUsers[roomCode].push(user);
    
    console.log(`User ${userName} (${socket.id}) joined room ${roomCode}`);

    // Notify other users in the room that a new user has joined
    socket.to(roomCode).emit('user-joined', user);

    // Send the list of existing users to the newly joined user
    const existingUsers = roomUsers[roomCode].filter(u => u.socketId !== socket.id);
    socket.emit('all-users', existingUsers);

    // Store room info on socket for easy cleanup on disconnect
    socket.roomCode = roomCode;
    socket.userId = userId;
  });

  // Relay WebRTC signaling data (offer, answer, ice candidates)
  socket.on('signal', ({ to, signal }) => {
    io.to(to).emit('signal', {
      from: socket.id,
      signal
    });
  });

  // Relay real-time chat messages
  socket.on('chat-message', (messageData) => {
    const roomCode = socket.roomCode;
    if (roomCode) {
      // Broadcast to everyone in the room, including sender
      io.in(roomCode).emit('chat-message', {
        senderId: socket.userId,
        senderName: messageData.senderName,
        text: messageData.text,
        time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
      });
    }
  });

  // Relay hand-raise state changes
  socket.on('toggle-hand', (isRaised) => {
    const roomCode = socket.roomCode;
    if (roomCode && roomUsers[roomCode]) {
      const user = roomUsers[roomCode].find(u => u.socketId === socket.id);
      if (user) {
        user.handRaised = isRaised;
        io.in(roomCode).emit('user-hand-toggled', {
          socketId: socket.id,
          userId: socket.userId,
          handRaised: isRaised,
          userName: user.userName
        });
      }
    }
  });

  // Relay mic/cam state changes
  socket.on('toggle-media', ({ type, isActive }) => {
    const roomCode = socket.roomCode;
    if (roomCode && roomUsers[roomCode]) {
      const user = roomUsers[roomCode].find(u => u.socketId === socket.id);
      if (user) {
        if (type === 'audio') user.micActive = isActive;
        if (type === 'video') user.camActive = isActive;
        
        socket.to(roomCode).emit('user-media-toggled', {
          socketId: socket.id,
          userId: socket.userId,
          type,
          isActive
        });
      }
    }
  });

  // Collaborative whiteboard sync: draw lines
  socket.on('draw-line', (drawData) => {
    const roomCode = socket.roomCode;
    if (roomCode) {
      socket.to(roomCode).emit('draw-line', drawData);
    }
  });

  // Collaborative whiteboard sync: clear canvas
  socket.on('clear-whiteboard', () => {
    const roomCode = socket.roomCode;
    if (roomCode) {
      socket.to(roomCode).emit('clear-whiteboard');
    }
  });

  // Live Captions: Broadcast speech text to peers
  socket.on('speech-transcription', (text) => {
    const roomCode = socket.roomCode;
    if (roomCode && roomUsers[roomCode]) {
      const user = roomUsers[roomCode].find(u => u.socketId === socket.id);
      if (user) {
        socket.to(roomCode).emit('speech-transcription', {
          senderName: user.userName,
          text: text
        });
      }
    }
  });

  // Relay security alerts (proctoring warnings)
  socket.on('security-alert', ({ type, detail }) => {
    const roomCode = socket.roomCode;
    if (roomCode && roomUsers[roomCode]) {
      const user = roomUsers[roomCode].find(u => u.socketId === socket.id);
      if (user) {
        io.in(roomCode).emit('user-security-alert', {
          socketId: socket.id,
          userId: socket.userId,
          userName: user.userName,
          type,
          detail,
          time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })
        });
      }
    }
  });

  // Handle client disconnection
  socket.on('disconnect', () => {
    console.log(`Socket disconnected: ${socket.id}`);
    const roomCode = socket.roomCode;
    
    if (roomCode && roomUsers[roomCode]) {
      // Find the user details
      const userIndex = roomUsers[roomCode].findIndex(u => u.socketId === socket.id);
      if (userIndex !== -1) {
        const user = roomUsers[roomCode][userIndex];
        // Remove from list
        roomUsers[roomCode].splice(userIndex, 1);
        
        // Clean up empty room
        if (roomUsers[roomCode].length === 0) {
          delete roomUsers[roomCode];
        } else {
          // Notify other peers to close peer connections
          socket.to(roomCode).emit('user-disconnected', socket.id);
        }
      }
    }
  });
});

server.listen(PORT, () => {
  console.log(`Google Meet Clone server running on http://localhost:${PORT}`);
});
