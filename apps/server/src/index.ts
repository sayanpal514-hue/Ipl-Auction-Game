import 'dotenv/config';
import http from 'node:http';
import express from 'express';
import cors from 'cors';
import { Server } from 'socket.io';
import { createDbClient } from './db';
import { createRedisStore } from './redis';
import { AuctionEngine } from './auction/engine';
import { createPlayersRouter } from './routes/players';
import { createRoomsRouter } from './routes/rooms';

export async function createAppServer() {
  const db = createDbClient();
  await db.init();
  const redis = createRedisStore();

  const app = express();
  app.use(cors({ origin: process.env.CORS_ORIGIN || '*' }));
  app.use(express.json());

  const httpServer = http.createServer(app);
  const io = new Server(httpServer, {
    cors: {
      origin: process.env.CORS_ORIGIN || '*',
      methods: ['GET', 'POST', 'PATCH'],
    },
  });

  const engine = new AuctionEngine(db, redis, io);
  engine.startIdleSweeper();

  app.get('/health', (_req, res) => {
    res.json({ status: 'ok', service: 'ipl-auction-server' });
  });

  app.use('/api/players', createPlayersRouter(db));
  app.use('/api/rooms', createRoomsRouter(db, engine, io));

  io.on('connection', (socket) => {
    let joinedRoomCode: string | null = null;
    let joinedPlayerId: string | null = null;

    socket.on('room:join', async ({ roomCode, playerId, displayName, franchise }) => {
      try {
        const code = String(roomCode || '').toUpperCase();
        if (!code) return;
        socket.join(code);
        joinedRoomCode = code;
        joinedPlayerId = playerId || null;

        if (playerId) {
          await engine.markConnected(code, playerId);
        }
        const state = await engine.getRoomFullState(code);
        if (state) {
          socket.emit('room:state', state);
          io.to(code).emit('room:player_update', {
            players: state.teams,
            spectators: state.spectators,
            lastJoined: { displayName, franchise },
          });
        }
      } catch (err: any) {
        socket.emit('auction:error', { message: err.message || 'Failed to join room' });
      }
    });

    socket.on('auction:nominate', async ({ roomCode, playerId, requesterId }) => {
      try {
        const code = String(roomCode || '').toUpperCase();
        await engine.nominatePlayer(code, requesterId || joinedPlayerId || '', playerId);
      } catch (err: any) {
        socket.emit('auction:error', { message: err.message || 'Failed to nominate player' });
      }
    });

    socket.on('auction:bid', async ({ roomCode, teamId, amount, requesterId }) => {
      try {
        const code = String(roomCode || '').toUpperCase();
        await engine.placeBid(code, teamId, Number(amount), requesterId || joinedPlayerId || undefined);
      } catch (err: any) {
        socket.emit('auction:error', { message: err.message || 'Bid rejected' });
      }
    });

    socket.on('auction:sold', async ({ roomCode, requesterId }) => {
      try {
        const code = String(roomCode || '').toUpperCase();
        await engine.confirmSold(code, requesterId || joinedPlayerId || '');
      } catch (err: any) {
        socket.emit('auction:error', { message: err.message || 'Cannot confirm SOLD' });
      }
    });

    socket.on('auction:unsold', async ({ roomCode, requesterId }) => {
      try {
        const code = String(roomCode || '').toUpperCase();
        await engine.markUnsold(code, requesterId || joinedPlayerId || '');
      } catch (err: any) {
        socket.emit('auction:error', { message: err.message || 'Cannot mark UNSOLD' });
      }
    });

    socket.on('auction:rtm', async ({ roomCode, teamId, requesterId }) => {
      try {
        const code = String(roomCode || '').toUpperCase();
        await engine.claimRtm(code, teamId, requesterId || joinedPlayerId || undefined);
      } catch (err: any) {
        socket.emit('auction:error', { message: err.message || 'RTM claim failed' });
      }
    });

    socket.on('auction:rtm_decline', async ({ roomCode, teamId, requesterId }) => {
      try {
        const code = String(roomCode || '').toUpperCase();
        await engine.declineRtm(code, teamId, requesterId || joinedPlayerId || undefined);
      } catch (err: any) {
        socket.emit('auction:error', { message: err.message || 'RTM decline failed' });
      }
    });

    socket.on('disconnect', async () => {
      if (joinedRoomCode && joinedPlayerId) {
        await engine.markDisconnected(joinedRoomCode, joinedPlayerId);
      }
    });
  });

  return {
    app,
    httpServer,
    io,
    db,
    redis,
    engine,
    async close() {
      engine.stopAll();
      await io.close();
      await redis.close();
      await db.close();
    },
  };
}

if (require.main === module) {
  const PORT = Number(process.env.PORT || 4000);
  createAppServer()
    .then(({ httpServer }) => {
      httpServer.listen(PORT, () => {
        console.log(`[Server] IPL Auction Live listening on http://localhost:${PORT}`);
      });
    })
    .catch((err) => {
      console.error('[Server] Fatal startup error:', err);
      process.exit(1);
    });
}
