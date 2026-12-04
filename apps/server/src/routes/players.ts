import { Router } from 'express';
import type { DbClient } from '../db';

export function createPlayersRouter(db: DbClient) {
  const router = Router();

  // GET /api/players?role=&country=&capped=&set=&min_price=&max_price=&search=&sort=&room_code=
  router.get('/', async (req, res) => {
    try {
      const { role, country, capped, set, min_price, max_price, search, sort, room_code } = req.query;
      let roomId: string | undefined;
      if (typeof room_code === 'string' && room_code.trim()) {
        const room = await db.getRoomByCode(room_code.trim().toUpperCase());
        if (room) roomId = room.id;
      }

      const players = await db.listPlayers({
        role: typeof role === 'string' ? role : undefined,
        country: typeof country === 'string' ? country : undefined,
        capped: typeof capped === 'string' ? capped : undefined,
        set: typeof set === 'string' && set !== 'All' && set !== '' ? Number(set) : undefined,
        minPrice: typeof min_price === 'string' && min_price !== '' ? Number(min_price) : undefined,
        maxPrice: typeof max_price === 'string' && max_price !== '' ? Number(max_price) : undefined,
        search: typeof search === 'string' ? search : undefined,
        sort: (typeof sort === 'string' ? sort : 'set_asc') as any,
        roomId,
      });

      res.json({ players, count: players.length });
    } catch (err: any) {
      res.status(500).json({ error: err.message || 'Failed to fetch players' });
    }
  });

  // GET /api/players/:id
  router.get('/:id', async (req, res) => {
    try {
      const player = await db.getPlayerById(req.params.id);
      if (!player) return res.status(404).json({ error: 'Player not found' });
      res.json({ player });
    } catch (err: any) {
      res.status(500).json({ error: err.message || 'Failed to fetch player' });
    }
  });

  return router;
}
