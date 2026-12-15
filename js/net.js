// Red: el anfitrión es la autoridad. Los demás se conectan por PeerJS (WebRTC).
const PREFIX = 'sobremesa-v1-';

export function makeCode() {
  const L = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  return Array.from({ length: 4 }, () => L[Math.floor(Math.random() * L.length)]).join('');
}

// Anfitrión: recibe conexiones y reenvía mensajes al juego.
export class HostNet {
  constructor(code, { onMessage, onLeave, onReady, onError }) {
    this.conns = new Map();
    this.code = code;
    if (!window.Peer) { onError?.('No se pudo cargar la conexión online'); return; }
    this.peer = new window.Peer(PREFIX + code, { debug: 0 });
    this.peer.on('open', () => onReady?.());
    this.peer.on('error', e => onError?.(e.type === 'unavailable-id' ? 'Ese código ya está en uso, probá de nuevo' : 'Error de conexión: ' + e.type));
    this.peer.on('connection', conn => {
      conn.on('open', () => this.conns.set(conn.peer, conn));
      conn.on('data', d => onMessage(conn.peer, d));
      const bye = () => { if (this.conns.delete(conn.peer)) onLeave(conn.peer); };
      conn.on('close', bye); conn.on('error', bye);
    });
  }
  send(id, msg) { const c = this.conns.get(id); if (c && c.open) c.send(msg); }
  broadcast(msg) { for (const c of this.conns.values()) if (c.open) c.send(msg); }
  close() { this.peer?.destroy(); }
}

// Invitado: se conecta a la sala del anfitrión.
export class GuestNet {
  constructor(code, { onMessage, onOpen, onClose, onError }) {
    if (!window.Peer) { onError?.('No se pudo cargar la conexión online'); return; }
    this.peer = new window.Peer({ debug: 0 });
    let opened = false;
    const t = setTimeout(() => { if (!opened) onError?.('No encontré la sala ' + code); }, 12000);
    this.peer.on('open', id => {
      this.id = id;
      this.conn = this.peer.connect(PREFIX + code, { reliable: true });
      this.conn.on('open', () => { opened = true; clearTimeout(t); onOpen(id); });
      this.conn.on('data', onMessage);
      this.conn.on('close', () => onClose?.());
    });
    this.peer.on('error', e => { clearTimeout(t); onError?.(e.type === 'peer-unavailable' ? 'No existe la sala ' + code : 'Error de conexión: ' + e.type); });
  }
  send(msg) { if (this.conn?.open) this.conn.send(msg); }
  close() { this.peer?.destroy(); }
}
