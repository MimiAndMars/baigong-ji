// Invite keys, reconnect credentials, names and game messages only go through
// the encrypted RTCDataChannel. The signalling service sees random peer IDs.
export function token() {
    return Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('');
}
export function send(wire, packet) {
    if (!wire?.open)
        return false;
    try {
        const sent = wire.send(JSON.stringify(packet));
        if (sent)
            sent.catch(() => wire.close());
        return true;
    }
    catch {
        wire.close();
        return false;
    }
}
async function getRoute(wire) {
    const stats = await wire.peerConnection.getStats();
    let pair;
    stats.forEach((item) => {
        if (item.type === 'transport' && item.selectedCandidatePairId)
            pair = stats.get(item.selectedCandidatePairId);
        if (!pair && item.type === 'candidate-pair' && item.nominated && item.state === 'succeeded')
            pair = item;
    });
    if (!pair)
        return 'connecting';
    const types = [pair.localCandidateId, pair.remoteCandidateId].map((id) => stats.get(id)?.candidateType);
    return types.includes('relay') ? 'relay' : 'direct';
}
export class Transport {
    host;
    roomId;
    handlers;
    peer;
    outbound;
    wires = new Map();
    closed = false;
    retry;
    dialTimer;
    tries = 0;
    dialing = false;
    refresh = () => {
        if (!this.closed && !document.hidden) {
            if (!this.peer?.open)
                void this.start();
            else
                this.dial();
        }
    };
    constructor(host, roomId, handlers) {
        this.host = host;
        this.roomId = roomId;
        this.handlers = handlers;
        window.addEventListener('online', this.refresh);
        window.addEventListener('pageshow', this.refresh);
        document.addEventListener('visibilitychange', this.refresh);
    }
    async start() {
        if (this.closed || this.dialing || this.peer?.open)
            return;
        this.dialing = true;
        window.clearTimeout(this.retry);
        this.retry = undefined;
        try {
            if (typeof RTCPeerConnection === 'undefined') {
                this.handlers.signal(false, '浏览器不支持联机，请用 Safari 或 Chrome');
                return;
            }
            // Load networking only when somebody creates or joins a table.
            await import('./vendor-peer.js');
            const Peer = window.Peer;
            if (this.closed)
                return;
            if (this.peer && !this.peer.destroyed) {
                if (this.peer.disconnected)
                    this.peer.reconnect();
                return;
            }
            const peer = new Peer('bgj1-' + (this.host ? this.roomId : token()), { secure: true, debug: 0 });
            this.peer = peer;
            peer.on('open', () => {
                if (this.closed || this.peer !== peer)
                    return;
                this.tries = 0;
                this.handlers.signal(true, '');
                this.dial();
            });
            peer.on('connection', (wire) => {
                if (!this.host || this.closed || this.wires.size >= 10)
                    return wire.close();
                this.watch(wire);
            });
            peer.on('call', (call) => call.close());
            peer.on('disconnected', () => this.reconnect(peer));
            peer.on('close', () => this.reconnect(peer));
            peer.on('error', (err) => {
                if (this.closed || this.peer !== peer)
                    return;
                if (err.type === 'peer-unavailable') {
                    // PeerJS doesn't emit "close" if the channel never opened.
                    if (this.outbound && !this.outbound.open)
                        this.wires.get(this.outbound)?.();
                    this.handlers.signal(false, '暂时找不到房主，请确认邀请仍然有效');
                    this.redial();
                }
                else if (!peer.open)
                    this.reconnect(peer);
            });
        }
        catch {
            if (!this.closed)
                this.handlers.signal(false, '联机组件未能加载，请联网刷新后重试');
        }
        finally {
            this.dialing = false;
        }
    }
    reconnect(peer) {
        if (this.closed || this.peer !== peer || this.retry !== undefined)
            return;
        this.handlers.signal(false, '配对服务连接中，请检查网络');
        this.retry = window.setTimeout(() => {
            this.retry = undefined;
            void this.start();
        }, Math.min(10000, 1500 * ++this.tries));
    }
    redial() {
        if (this.closed || this.host)
            return;
        clearTimeout(this.dialTimer);
        this.dialTimer = window.setTimeout(() => this.dial(), 2500);
    }
    dial() {
        if (this.closed || this.host || !this.peer?.open || this.outbound)
            return;
        try {
            const wire = this.peer.connect('bgj1-' + this.roomId, { reliable: true });
            this.outbound = wire;
            this.watch(wire);
        }
        catch {
            this.redial();
        }
    }
    watch(wire) {
        let last = Date.now();
        let closed = false;
        let attempts = 0;
        let route = 'connecting';
        const measure = () => {
            if (!wire.open || closed || route !== 'connecting' || attempts++ > 5)
                return;
            getRoute(wire)
                .then((r) => {
                if (!closed && r !== 'connecting') {
                    route = r;
                    this.handlers.route(wire, r);
                }
            })
                .catch(() => { });
        };
        const clock = window.setInterval(() => {
            if (Date.now() - last > (wire.open ? 30000 : 18000))
                return end();
            if (!wire.open)
                return;
            measure();
            send(wire, { op: 'ping' });
        }, 5000);
        const end = () => {
            if (closed)
                return;
            closed = true;
            clearInterval(clock);
            this.wires.delete(wire);
            if (wire === this.outbound) {
                this.outbound = undefined;
                this.redial();
            }
            wire.close();
            if (!this.closed)
                this.handlers.close(wire);
        };
        this.wires.set(wire, end);
        wire.on('close', end);
        wire.on('error', end);
        wire.on('open', () => {
            if (this.closed || closed)
                return end();
            last = Date.now();
            this.handlers.open(wire);
            measure();
        });
        wire.on('data', (raw) => {
            if (closed || this.closed)
                return;
            if (typeof raw !== 'string' || raw.length > (this.host ? 1500 : 300000))
                return end();
            let packet;
            try {
                packet = JSON.parse(raw);
            }
            catch {
                return end();
            }
            if (!packet || typeof packet.op !== 'string')
                return end();
            last = Date.now();
            if (packet.op === 'ping')
                return void send(wire, { op: 'pong' });
            if (packet.op !== 'pong')
                this.handlers.message(wire, packet);
        });
    }
    destroy(flush = false) {
        this.closed = true;
        clearTimeout(this.retry);
        clearTimeout(this.dialTimer);
        window.removeEventListener('online', this.refresh);
        window.removeEventListener('pageshow', this.refresh);
        document.removeEventListener('visibilitychange', this.refresh);
        const finish = () => {
            for (const end of this.wires.values())
                end();
            this.peer?.destroy();
        };
        // Let the final leave/end packet drain before closing the data channels.
        if (flush)
            window.setTimeout(finish, 350);
        else
            finish();
    }
}
