/**
 * WaveLink Relay Server (HTTP)
 *
 * A minimal Socket.io server that receives audio data from a
 * "transmitter" client and relays it to all "receiver" clients.
 */

import { createServer } from 'http';
import { Server } from 'socket.io';

const PORT = 3001;

const httpServer = createServer();
const io = new Server(httpServer, {
  cors: {
    origin: '*',
    methods: ['GET', 'POST'],
  },
  maxHttpBufferSize: 1e7, // 10 MB
});

let transmitterSocket = null;
const receivers = new Set();

io.on('connection', (socket) => {
  console.log(`[+] Client connected: ${socket.id}`);

  socket.on('register', (role) => {
    if (role === 'transmitter') {
      transmitterSocket = socket;
      console.log(`[TX] Transmitter registered: ${socket.id}`);
      receivers.forEach((r) => r.emit('transmitter_status', true));
    } else if (role === 'receiver') {
      receivers.add(socket);
      console.log(`[RX] Receiver registered: ${socket.id} (total: ${receivers.size})`);
      socket.emit('transmitter_status', !!transmitterSocket);
    }
  });

  // Relay audio data from transmitter -> all receivers
  socket.on('audio_data', (data) => {
    receivers.forEach((r) => {
      r.emit('audio_data', data);
    });
  });

  // Relay modulation parameters so receivers can track
  socket.on('mod_params', (params) => {
    receivers.forEach((r) => {
      r.emit('mod_params', params);
    });
  });

  socket.on('disconnect', () => {
    console.log(`[-] Client disconnected: ${socket.id}`);
    if (socket === transmitterSocket) {
      transmitterSocket = null;
      receivers.forEach((r) => r.emit('transmitter_status', false));
      console.log('[TX] Transmitter disconnected');
    }
    receivers.delete(socket);
  });
});

httpServer.listen(PORT, () => {
  console.log(`\n  ⚡ WaveLink Relay Server running on http://localhost:${PORT}\n`);
});
