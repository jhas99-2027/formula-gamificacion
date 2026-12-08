/* =========================================================
   CONEXIÓN ENTRE DISPOSITIVOS (PeerJS / WebRTC, sin cuentas)
   El presentador crea una sala con un código. Cada piloto se
   conecta directamente al presentador. Este adaptador ofrece las
   mismas funciones que usa el juego: emit/on (mensajes del
   presentador), presence (estado de cada piloto), peers/onPeers.
   ========================================================= */
const PEER_PREFIX = 'formula-gamificacion-';
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // sin 0/O ni 1/I

function makeCode(){
  let s = '';
  for(let i = 0; i < 5; i++) s += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
  return s;
}

function createRoom(isHost, code, onReady, onFail){
  const listeners = {}, peerCbs = [], connCbs = [];
  const others = new Map();          // id -> { peer, presence, conn, t }
  let selfId = null, myPres = {}, connected = false, ready = false, peer = null, hostConn = null;

  const me = () => ({ peer:selfId || 'yo', isMe:true, sameTab:true, kind:'viewer', guest:false, by:null, presence:myPres, updatedAt:Date.now() });
  const list = () => [me(), ...[...others.values()].map(o => ({ peer:o.peer, isMe:false, sameTab:false, kind:'viewer', guest:false, by:null, presence:o.presence, updatedAt:o.t }))];
  const notify = (joined = [], left = []) => {
    const peers = list();
    peerCbs.forEach(f => { try{ f({ peers, joined, left, updated:[] }); }catch(e){ console.error(e); } });
  };
  const setConn = v => { if(connected !== v){ connected = v; connCbs.forEach(f => f(v)); } };
  const done = () => { if(!ready){ ready = true; onReady(api); } };
  const fail = why => { if(!ready){ try{ peer && peer.destroy(); }catch(e){} onFail(why); } };

  const api = {
    code,
    emit: async (topic, data) => {
      const msg = { t:'emit', topic, data };
      others.forEach(o => { if(o.conn && o.conn.open){ try{ o.conn.send(msg); }catch(e){} } });
    },
    on: (topic, f) => { (listeners[topic] = listeners[topic] || []).push(f); return () => {}; },
    presence: async patch => {
      const next = { ...myPres };
      for(const k in patch){ if(patch[k] === null) delete next[k]; else next[k] = patch[k]; }
      myPres = next;
      if(!isHost && hostConn && hostConn.open){ try{ hostConn.send({ t:'pres', pres:myPres }); }catch(e){} }
      notify();
    },
    peers: list,
    onPeers: f => { peerCbs.push(f); setTimeout(() => f({ peers:list(), joined:list(), left:[], updated:[] }), 0); return () => {}; },
    onConnection: f => { connCbs.push(f); setTimeout(() => f(connected), 0); return () => {}; },
    connected: () => connected
  };

  const opts = { debug:0, config:{ iceServers:[{ urls:'stun:stun.l.google.com:19302' }, { urls:'stun:global.stun.twilio.com:3478' }] } };

  /* ---------- Presentador ---------- */
  if(isHost){
    peer = new Peer(PEER_PREFIX + code, opts);
    peer.on('open', id => { selfId = id; setConn(true); done(); });
    peer.on('disconnected', () => { setConn(false); setTimeout(() => { try{ peer.reconnect(); }catch(e){} }, 2000); });
    peer.on('error', err => {
      if(!ready) return fail(err && err.type === 'unavailable-id' ? 'codigo-ocupado' : (err && err.type) || 'error');
      if(err && ['network', 'server-error', 'socket-error', 'socket-closed'].includes(err.type)) setConn(false);
    });
    peer.on('connection', conn => {
      conn.on('open', () => {
        const old = others.get(conn.peer);
        if(old && old.conn !== conn){ try{ old.conn.close(); }catch(e){} }
        others.set(conn.peer, { peer:conn.peer, presence:{}, conn, t:Date.now() });
        notify([{ peer:conn.peer }]);
      });
      conn.on('data', m => {
        if(!m || typeof m !== 'object' || m.t !== 'pres' || !m.pres || typeof m.pres !== 'object') return;
        const o = others.get(conn.peer);
        if(o && o.conn === conn){ o.presence = m.pres; o.t = Date.now(); notify(); }
      });
      const drop = () => {
        const o = others.get(conn.peer);
        if(o && o.conn === conn){ others.delete(conn.peer); notify([], [{ peer:conn.peer }]); }
      };
      conn.on('close', drop);
      conn.on('error', drop);
    });
    return api;
  }

  /* ---------- Piloto ---------- */
  const hostId = PEER_PREFIX + code;
  let retryTimer = null;
  const connectHost = () => {
    clearTimeout(retryTimer);
    if(!peer || peer.destroyed) return;
    if(peer.disconnected){ try{ peer.reconnect(); }catch(e){} retryTimer = setTimeout(connectHost, 3000); return; }
    const c = peer.connect(hostId, { reliable:true, serialization:'json' });
    hostConn = c;
    const guard = setTimeout(() => { if(!c.open){ try{ c.close(); }catch(e){} if(!ready) fail('sin-respuesta'); else retryTimer = setTimeout(connectHost, 3000); } }, 12000);
    c.on('open', () => {
      clearTimeout(guard);
      others.set(hostId, { peer:hostId, presence:{ role:'host' }, conn:c, t:Date.now() });
      setConn(true);
      try{ c.send({ t:'pres', pres:myPres }); }catch(e){}
      notify([{ peer:hostId }]);
      done();
    });
    c.on('data', m => {
      if(m && typeof m === 'object' && m.t === 'emit' && typeof m.topic === 'string'){
        (listeners[m.topic] || []).forEach(f => f({ peer:hostId, isMe:false, sameTab:false, kind:'viewer', guest:false, by:null, topic:m.topic, data:m.data }));
      }
    });
    c.on('close', () => {
      if(hostConn !== c) return;
      others.delete(hostId);
      setConn(false);
      notify([], [{ peer:hostId }]);
      retryTimer = setTimeout(connectHost, 3000);   // reconexión automática
    });
  };
  peer = new Peer(opts);
  peer.on('open', id => { selfId = id; connectHost(); });
  peer.on('disconnected', () => { setTimeout(() => { try{ peer.reconnect(); }catch(e){} }, 2000); });
  peer.on('error', err => {
    const type = err && err.type;
    if(type === 'peer-unavailable'){
      if(!ready) fail('sala-no-encontrada');
      else retryTimer = setTimeout(connectHost, 3000);
      return;
    }
    if(!ready) fail(type || 'error');
  });
  return api;
}

