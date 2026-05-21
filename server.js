const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const path = require('path');

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
    cors: {
        origin: "*",
        methods: ["GET", "POST"]
    }
});

// Serve static game files for easy browser testing
app.use(express.static(path.join(__dirname, 'app/src/main/assets/game')));

const rooms = new Map(); // roomCode -> roomData

// Generate a random 4-digit room code
function generateRoomCode() {
    let code;
    do {
        code = Math.floor(1000 + Math.random() * 9000).toString();
    } while (rooms.has(code));
    return code;
}

io.on('connection', (socket) => {
    console.log(`Socket connected: ${socket.id}`);

    // Create Room
    socket.on('create-room', () => {
        const code = generateRoomCode();
        rooms.set(code, {
            p1: socket.id,
            p2: null,
            state: 'waiting'
        });
        socket.join(code);
        socket.emit('room-created', { code, role: 'p1' });
        console.log(`Room created: ${code} by ${socket.id}`);
    });

    // Join Room
    socket.on('join-room', (code) => {
        const room = rooms.get(code);
        if (!room) {
            socket.emit('error-message', '房間代碼不存在 Room code does not exist.');
            return;
        }
        if (room.p2) {
            socket.emit('error-message', '此房間已滿 Room is full.');
            return;
        }

        room.p2 = socket.id;
        room.state = 'playing';
        socket.join(code);
        
        // Notify the joining player
        socket.emit('room-joined', { code, role: 'p2' });
        
        // Notify both players that game can start
        io.to(code).emit('game-ready', { roomCode: code });
        console.log(`Socket ${socket.id} joined room ${code} as p2`);
    });

    // Relay Game Events
    // 1. Ball Spawn (triggered by P1/Host)
    socket.on('sync-spawn', (data) => {
        const code = getSocketRoom(socket);
        if (code) {
            socket.to(code).emit('sync-spawn', data);
        }
    });

    // 2. Deflection (Hit)
    socket.on('sync-deflect', (data) => {
        const code = getSocketRoom(socket);
        if (code) {
            socket.to(code).emit('sync-deflect', data);
        }
    });

    // 3. Miss (Score Point)
    socket.on('sync-miss', (data) => {
        const code = getSocketRoom(socket);
        if (code) {
            socket.to(code).emit('sync-miss', data);
        }
    });

    // 4. Pause / Resume / Quit
    socket.on('sync-pause', () => {
        const code = getSocketRoom(socket);
        if (code) socket.to(code).emit('sync-pause');
    });

    socket.on('sync-resume', () => {
        const code = getSocketRoom(socket);
        if (code) socket.to(code).emit('sync-resume');
    });

    socket.on('sync-quit', () => {
        const code = getSocketRoom(socket);
        if (code) socket.to(code).emit('sync-quit');
    });

    // Disconnect handling
    socket.on('disconnect', () => {
        console.log(`Socket disconnected: ${socket.id}`);
        for (const [code, room] of rooms.entries()) {
            if (room.p1 === socket.id || room.p2 === socket.id) {
                io.to(code).emit('player-left', { role: room.p1 === socket.id ? 'p1' : 'p2' });
                rooms.delete(code);
                console.log(`Room ${code} closed due to player disconnect.`);
                break;
            }
        }
    });
});

function getSocketRoom(socket) {
    const activeRooms = Array.from(socket.rooms).filter(r => r !== socket.id);
    return activeRooms[0];
}

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
    console.log(`Server listening on port ${PORT}`);
});
