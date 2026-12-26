import express from 'express';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';
import { Server } from 'socket.io';
import { isSupportedLanguage, synthesizeSpeech, translateText } from './services.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');
const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: true, credentials: true },
  maxHttpBufferSize: 32_000,
});

app.use(express.json({ limit: '32kb' }));

// Rooms are intentionally small and ephemeral: a call is for two people and
// does not require an account, a database, or an installed guest app.
const rooms = new Map();
const ROOM_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function makeRoomId() {
  let id;
  do {
    id = Array.from({ length: 6 }, () => ROOM_ALPHABET[Math.floor(Math.random() * ROOM_ALPHABET.length)]).join('');
  } while (rooms.has(id));
  return id;
}

function publicParticipant(participant) {
  return {
    id: participant.id,
    name: participant.name,
    language: participant.language,
    role: participant.role,
    video: participant.video !== false,
    audio: participant.audio !== false,
    joinedAt: participant.joinedAt,
  };
}

function roomParticipants(room) {
  return [...room.participants.values()].map(publicParticipant);
}

function broadcastRoom(room) {
  io.to(room.id).emit('room-state', {
    roomId: room.id,
    participants: roomParticipants(room),
  });
}

function removeParticipant(socket, roomId, reason = 'left') {
  const room = rooms.get(roomId);
  if (!room) return;
  const participant = room.participants.get(socket.id);
  if (!participant) return;
  room.participants.delete(socket.id);
  socket.to(roomId).emit('peer-left', {
    participant: publicParticipant(participant),
    reason,
  });
  broadcastRoom(room);
  if (!room.participants.size) {
    // Keep a just-created room available for a short grace period, but do not
    // let abandoned rooms accumulate forever.
    room.emptySince = Date.now();
  } else {
    room.emptySince = null;
  }
}

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, rooms: rooms.size, service: 'BridgeCall' });
});

app.post('/api/rooms', (req, res) => {
  const name = String(req.body?.name || 'Host').trim().slice(0, 40) || 'Host';
  const language = isSupportedLanguage(req.body?.language) ? req.body.language : 'en';
  const roomId = makeRoomId();
  rooms.set(roomId, {
    id: roomId,
    createdAt: Date.now(),
    emptySince: Date.now(),
    hostProfile: { name, language },
    participants: new Map(),
  });
  res.status(201).json({
    roomId,
    joinPath: `/join/${roomId}`,
    hostPath: `/room/${roomId}`,
  });
});

app.get('/api/rooms/:roomId', (req, res) => {
  const room = rooms.get(req.params.roomId.toUpperCase());
  if (!room) return res.status(404).json({ error: 'This call link is invalid or has expired.' });
  res.json({
    roomId: room.id,
    participantCount: room.participants.size,
    hostName: room.hostProfile?.name || 'Your guest',
    hostLanguage: room.hostProfile?.language || 'en',
  });
});

app.post('/api/translate', async (req, res) => {
  try {
    const result = await translateText(req.body?.text, req.body?.source, req.body?.target);
    res.json(result);
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
});

app.post('/api/tts', async (req, res) => {
  try {
    const result = await synthesizeSpeech(req.body?.text, req.body?.language);
    res.set({
      'Content-Type': 'audio/mpeg',
      'Content-Length': result.audio.length,
      'X-Voice-Provider': result.provider,
      'Cache-Control': 'private, max-age=300',
    });
    res.send(result.audio);
  } catch (error) {
    res.status(503).json({ error: error.message });
  }
});

io.on('connection', (socket) => {
  socket.on('join-room', (payload = {}, callback) => {
    const roomId = String(payload.roomId || '').toUpperCase();
    const room = rooms.get(roomId);
    const reply = typeof callback === 'function' ? callback : () => {};
    if (!room) return reply({ ok: false, error: 'This call link is invalid or has expired.' });

    const existing = room.participants.get(socket.id);
    if (!existing && room.participants.size >= 2) {
      return reply({ ok: false, error: 'This call already has two people. Ask the host for a new link.' });
    }

    const name = String(payload.name || room.hostProfile?.name || 'Guest').trim().slice(0, 40) || 'Guest';
    const language = isSupportedLanguage(payload.language) ? payload.language : 'en';
    const role = existing?.role || ([...room.participants.values()].some((p) => p.role === 'host') ? 'guest' : 'host');
    const participant = {
      id: socket.id,
      name,
      language,
      role,
      video: payload.video !== false,
      audio: payload.audio !== false,
      joinedAt: existing?.joinedAt || Date.now(),
    };
    room.participants.set(socket.id, participant);
    room.emptySince = null;
    socket.join(roomId);
    socket.data.roomId = roomId;

    reply({ ok: true, self: publicParticipant(participant), participants: roomParticipants(room) });
    socket.to(roomId).emit('peer-joined', { participant: publicParticipant(participant) });
    broadcastRoom(room);
  });

  socket.on('update-language', (payload = {}) => {
    const room = rooms.get(socket.data.roomId);
    const participant = room?.participants.get(socket.id);
    if (!room || !participant || !isSupportedLanguage(payload.language)) return;
    participant.language = payload.language;
    broadcastRoom(room);
  });

  socket.on('media-state', (payload = {}) => {
    const room = rooms.get(socket.data.roomId);
    const participant = room?.participants.get(socket.id);
    if (!room || !participant) return;
    participant.video = payload.video !== false;
    participant.audio = payload.audio !== false;
    socket.to(socket.data.roomId).emit('media-state', {
      from: socket.id,
      video: participant.video,
      audio: participant.audio,
    });
    broadcastRoom(room);
  });

  socket.on('signal', (payload = {}) => {
    const roomId = socket.data.roomId;
    const room = rooms.get(roomId);
    const target = room?.participants.get(payload.to);
    if (!room || !room.participants.has(socket.id) || !target || payload.to === socket.id) return;
    io.to(payload.to).emit('signal', { from: socket.id, data: payload.data });
  });

  socket.on('speech', async (payload = {}) => {
    const roomId = socket.data.roomId;
    const room = rooms.get(roomId);
    const sender = room?.participants.get(socket.id);
    if (!room || !sender) return;
    const text = String(payload.text || '').replace(/\s+/g, ' ').trim().slice(0, 1000);
    const source = isSupportedLanguage(payload.sourceLanguage) ? payload.sourceLanguage : sender.language;
    const clientId = String(payload.clientId || randomUUID()).slice(0, 100);
    const other = [...room.participants.values()].find((p) => p.id !== socket.id);
    if (!text || !other) {
      socket.emit('speech-error', { clientId, error: !text ? 'Say or type something first.' : 'Waiting for the other person to join.' });
      return;
    }

    try {
      const translated = await translateText(text, source, other.language);
      const base = {
        clientId,
        from: { id: sender.id, name: sender.name },
        original: text,
        translated: translated.text,
        sourceLanguage: source,
        targetLanguage: other.language,
        provider: translated.provider,
        createdAt: Date.now(),
      };
      // Send the same translated caption to both ends. The sender uses it to
      // complete its pending caption; only the remote end plays the voice.
      io.to(roomId).emit('translation', base);
    } catch (error) {
      socket.emit('speech-error', { clientId, error: error.message });
    }
  });

  socket.on('leave-room', () => {
    if (socket.data.roomId) removeParticipant(socket, socket.data.roomId);
    if (socket.data.roomId) socket.leave(socket.data.roomId);
    socket.data.roomId = null;
  });

  socket.on('disconnect', () => {
    if (socket.data.roomId) removeParticipant(socket, socket.data.roomId, 'disconnected');
  });
});

// Remove abandoned rooms periodically. Active calls are never expired.
setInterval(() => {
  const cutoff = Date.now() - 60 * 60 * 1000;
  for (const [id, room] of rooms) {
    if (!room.participants.size && room.emptySince && room.emptySince < cutoff) rooms.delete(id);
  }
}, 15 * 60 * 1000).unref();

// Serve the compiled single-page app. The history fallback makes shared links
// work when a guest opens them directly in a new browser tab.
const dist = path.join(root, 'dist');
app.use(express.static(dist));
app.get('*', (_req, res) => {
  res.sendFile(path.join(dist, 'index.html'), (error) => {
    if (error) res.status(503).send('BridgeCall is starting. Run npm run build and restart the server.');
  });
});

const port = Number(process.env.PORT || 3000);
server.listen(port, '0.0.0.0', () => {
  console.log(`BridgeCall listening on http://0.0.0.0:${port}`);
});
