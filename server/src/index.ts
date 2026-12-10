import 'dotenv/config';
import express from 'express';
import http from 'http';
import cors from 'cors';
import { Server } from 'socket.io';
import { ClientToServerEvents, ServerToClientEvents } from '@two-hands/shared';
import { RoomManager } from './roomManager';

const PORT = Number(process.env.PORT || 3001);
const CLIENT_ORIGIN = process.env.CLIENT_ORIGIN || '*';

const app = express();
app.use(
  cors({
    origin: CLIENT_ORIGIN === '*' ? true : CLIENT_ORIGIN.split(',').map((s) => s.trim()),
    credentials: true,
  })
);
app.use(express.json());

const httpServer = http.createServer(app);
const io = new Server<ClientToServerEvents, ServerToClientEvents>(httpServer, {
  cors: {
    origin: CLIENT_ORIGIN === '*' ? true : CLIENT_ORIGIN.split(',').map((s) => s.trim()),
    methods: ['GET', 'POST'],
    credentials: true,
  },
});

const roomManager = new RoomManager(io);

app.get('/health', (_req, res) => {
  res.json({
    ok: true,
    service: 'two-hands-one-disaster-server',
    rooms: roomManager.getRoomCount(),
  });
});

io.on('connection', (socket) => {
  roomManager.registerSocket(socket);
});

export function startServer(port = PORT): Promise<http.Server> {
  return new Promise((resolve) => {
    const server = httpServer.listen(port, () => {
      console.log(`[Server] Two Hands, One Disaster running on http://localhost:${port}`);
      resolve(server);
    });
  });
}

if (require.main === module) {
  startServer();
}
