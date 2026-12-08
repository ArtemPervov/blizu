import type { Express, RequestHandler, Response } from "express";
import type { AuthRequest } from "./app.js";
import { Store, now } from "./db.js";
import { tokenDigest } from "./membership.js";

// Only invalidation hints travel over this stream; messages stay behind their own access checks.
export function registerRealtime(app: Express, store: Store, requireUser: RequestHandler) {
  const connections=new Map<Response,string>();
  app.get('/api/events', requireUser, (req: AuthRequest, res) => {
    const userId = req.user!.id;
    if([...connections.values()].filter(id=>id===userId).length>=5){res.status(429).end();return;}
    connections.set(res,userId);
    const token = tokenDigest(req.cookies.blizu_session);
    res.set({'Content-Type':'text/event-stream','Cache-Control':'no-cache, no-transform',
      'X-Accel-Buffering':'no','Connection':'keep-alive'});
    res.flushHeaders();
    res.write('retry: 3000\nevent: ready\ndata: {}\n\n');
    const unsubscribe = store.subscribeChanges(id => {
      if (id === userId && !res.destroyed && !res.writableNeedDrain) res.write('event: change\ndata: {}\n\n');
    });
    const timer = setInterval(() => {
      const session = store.get(`SELECT 1 FROM sessions s JOIN users u ON u.id=s.userId WHERE s.token=?
        AND s.userId=? AND s.expiresAt>? AND u.status<>'blocked'
        AND NOT EXISTS(SELECT 1 FROM account_restrictions a WHERE a.userId=u.id)`, token,userId,now());
      if (!session) { res.end(); return; }
      res.write(': heartbeat\n\n');
    }, 15000);
    timer.unref();
    res.on('close', () => { clearInterval(timer); unsubscribe();connections.delete(res); });
  });
  return ()=>{for(const response of connections.keys())response.end();};
}
