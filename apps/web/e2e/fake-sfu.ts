import { once } from 'node:events';
import { createServer } from 'node:http';
import type { Browser } from '@playwright/test';

type Publish = { location: 'local'; trackName: string; mid: string };
type Pull = { location: 'remote'; sessionId: string; trackName: string };
type Call =
  | { op: 'stats' }
  | { op: 'remaining' }
  | { op: 'inventory' }
  | { op: 'new' }
  | {
      op: 'tracks/new';
      id: string;
      body:
        | { tracks: Publish[]; sessionDescription: RTCSessionDescriptionInit }
        | { tracks: Pull[]; sessionDescription?: never };
    }
  | { op: 'renegotiate'; id: string; body: { sessionDescription: RTCSessionDescriptionInit } }
  | {
      op: 'tracks/close';
      id: string;
      body: { tracks: { mid: string }[]; force: boolean; sessionDescription?: RTCSessionDescriptionInit };
    };

/** Runs entirely in a blank Chrome page. Node relays signalling only, never media. */
function provider() {
  if (!isSecureContext) throw new Error('The local SFU needs a secure context');
  // Chrome only starts decoding remote audio when a media element consumes a track in this page.
  type Link = { track: MediaStreamTrack; source?: MediaStreamTrack; sink?: HTMLAudioElement };
  type Session = { pc: RTCPeerConnection; publications: Map<string, string>; links: Map<string, Link> };
  const sessions = new Map<string, Session>();
  let audioAllocations = 0;
  // What a call leaves to stop: done after its answer, one piece at a time. Stopping a track waits for the media threads of
  // this page, which took up to 3 s on a busy runner, and the Worker gives a whole call 8 s.
  const tidy: (() => void)[] = [];
  const next = () => {
    tidy.shift()!();
    if (tidy.length) setTimeout(next);
  };
  const after = (step: () => void) => {
    if (tidy.push(step) === 1) setTimeout(next);
  };

  async function local(pc: RTCPeerConnection) {
    await pc.setLocalDescription();
    if (pc.iceGatheringState !== 'complete')
      await new Promise<void>((resolve, reject) => {
        const timer = setTimeout(() => finish(false), 4000);
        function finish(ok: boolean) {
          clearTimeout(timer);
          pc.onicegatheringstatechange = null;
          if (ok) resolve();
          else reject(new Error('ICE timeout'));
        }
        pc.onicegatheringstatechange = () => {
          if (pc.iceGatheringState === 'complete') finish(true);
        };
      });
    return pc.localDescription!.toJSON();
  }

  return async (call: Call) => {
    if (call.op === 'inventory') {
      // Count allocations as well as live tracks. A mic teardown followed by a fast recovery must still fail the test.
      let audio = 0;
      let video = 0;
      for (const { links } of sessions.values()) {
        for (const { track } of links.values()) {
          if (track.readyState !== 'live') continue;
          if (track.kind === 'audio') audio++;
          else video++;
        }
      }
      return { audio, video, audioAllocations };
    }
    if (call.op === 'remaining') {
      // Even a stopped track counts until its link is removed. Never wait for a closing PC to report RTP stats.
      let tracks = 0;
      for (const { links } of sessions.values()) tracks += links.size;
      return { tracks };
    }
    if (call.op === 'stats') {
      const result = { sessions: sessions.size, tracks: 0, receiving: 0, audible: 0, sending: 0 };
      for (const { pc, links } of sessions.values()) {
        result.tracks += links.size;
        (await pc.getStats()).forEach((r) => {
          if (r.type === 'inbound-rtp' && r.bytesReceived > 0) result.receiving++;
          if (r.type === 'inbound-rtp' && r.totalAudioEnergy > 0) result.audible++;
          if (r.type === 'outbound-rtp' && r.bytesSent > 0) result.sending++;
        });
      }
      return result;
    }
    if (call.op === 'new') {
      const sessionId = crypto.randomUUID().replaceAll('-', '');
      const pc = new RTCPeerConnection({ iceServers: [], bundlePolicy: 'max-bundle' });
      sessions.set(sessionId, { pc, publications: new Map(), links: new Map() });
      return { sessionId };
    }
    const session = sessions.get(call.id);
    if (call.op === 'tracks/close') {
      const { force, tracks, sessionDescription } = call.body;
      const results = tracks.map(({ mid }) => {
        const link = session?.links.get(mid);
        if (!session || !link) return { mid, errorCode: 'close_track_error' };
        session.links.delete(mid);
        for (const [name, published] of session.publications) {
          if (published === mid) session.publications.delete(name);
        }
        after(() => {
          if (link.sink) link.sink.srcObject = null;
          link.track.stop();
        });
        // A publication can feed several subscribers. Stop their copies as soon as it goes away.
        if (!link.source) {
          for (const peer of sessions.values())
            for (const copy of peer.links.values()) if (copy.source === link.track) after(() => copy.track.stop());
        }
        return { mid };
      });
      const reply = { tracks: results, requiresImmediateRenegotiation: false };
      if (force) {
        // The finished connection goes with this page. Closing one here held the page for 12 s on a busy runner, so that
        // every other call ran out of time.
        if (session && !session.links.size) sessions.delete(call.id);
        return reply;
      }
      if (!session || sessionDescription?.type !== 'offer') throw new Error('Invalid trim');
      await session.pc.setRemoteDescription(sessionDescription);
      return { ...reply, sessionDescription: await local(session.pc) };
    }
    if (!session) throw new Error('Unknown session');
    const { pc, publications, links } = session;
    if (call.op === 'renegotiate') {
      await pc.setRemoteDescription(call.body.sessionDescription);
      return {};
    }
    const { tracks, sessionDescription } = call.body;
    if (sessionDescription) {
      await pc.setRemoteDescription(sessionDescription);
      const results = tracks.map(({ mid, trackName, location }) => {
        const tr = pc.getTransceivers().find((t) => t.mid === mid);
        if (location !== 'local' || !tr) throw new Error('Invalid publication');
        publications.set(trackName, mid);
        const received = tr.receiver.track;
        if (received.kind === 'audio') {
          audioAllocations++;
          const sink = new Audio();
          sink.volume = 0.00001;
          sink.srcObject = new MediaStream([received]);
          void sink.play().catch(() => {});
          links.set(mid, { track: received, sink });
        } else links.set(mid, { track: received });
        return { mid, trackName };
      });
      return { tracks: results, sessionDescription: await local(pc), requiresImmediateRenegotiation: false };
    }
    const pending = tracks.map(({ sessionId, trackName, location }) => {
      const publisher = sessions.get(sessionId);
      const mid = publisher?.publications.get(trackName);
      const source = mid && publisher?.links.get(mid)?.track;
      if (location !== 'remote' || !source) throw new Error('Unknown publication');
      const track = source.clone();
      // This browser fixture must encode every video copy again. Downscale only these test copies
      // so that eight simultaneous screen encoders on one laptop cannot starve unrelated audio.
      const tr = pc.addTransceiver(track, {
        direction: 'sendonly',
        ...(track.kind === 'video'
          ? {
              sendEncodings: [
                { scaleResolutionDownBy: trackName === 'screen' ? 8 : 2, maxFramerate: 3, maxBitrate: 120000 },
              ],
            }
          : {}),
      });
      return { sessionId, trackName, source, track, tr };
    });
    const offer = await local(pc);
    const results = pending.map(({ sessionId, trackName, source, track, tr }) => {
      const mid = tr.mid!;
      if (track.kind === 'audio') audioAllocations++;
      links.set(mid, { source, track });
      return { sessionId, trackName, mid };
    });
    return { tracks: results, sessionDescription: offer, requiresImmediateRenegotiation: true };
  };
}

/** Minimal Cloudflare Realtime Connection API for local tests. No SFU credentials or external ICE servers. */
export async function fakeSfu(browser: Browser, port: number, token: string) {
  if (!token) throw new Error('Missing local SFU token');
  const context = await browser.newContext({ baseURL: `http://127.0.0.1:${port}` });
  const errors: string[] = [];
  try {
    const page = await context.newPage();
    await page.route('**/*', (route) => route.fulfill({ contentType: 'text/html', body: '<!doctype html>' }));
    await page.goto('/');
    const handle = await page.evaluateHandle(provider);
    let closing = false;
    const server = createServer(async (req, res) => {
      const reply = (status: number, data: object) => {
        res.writeHead(status, { 'Content-Type': 'application/json' }).end(JSON.stringify(data));
      };
      if (req.headers.authorization !== `Bearer ${token}`) return reply(401, { errorCode: 'unauthorized' });
      const match =
        /^\/v1\/apps\/e2e-local\/sessions\/(?:(new)|([\w-]+)\/(tracks\/new|tracks\/close|renegotiate))$/.exec(
          req.url ?? '',
        );
      if (!match) return reply(404, { errorCode: 'unknown_path' });
      const op = match[1] ?? match[3]!;
      try {
        if (req.method !== (op.endsWith('new') ? 'POST' : 'PUT')) throw new Error('Invalid method');
        let text = '';
        req.setEncoding('utf8');
        for await (const part of req) {
          text += part;
          if (text.length > 256 * 1024) throw new Error('Request too large');
        }
        if (op === 'new' && text) throw new Error('Unexpected session body');
        const call = op === 'new' ? { op } : { op, id: match[2], body: JSON.parse(text) };
        const result = await handle.evaluate((run, input) => run(input), call as Call);
        reply(op === 'new' ? 201 : 200, result);
      } catch {
        if (!closing) errors.push(`local SFU ${op} failed`);
        reply(500, { errorCode: 'local_error' });
      }
    });
    server.listen(port, '127.0.0.1');
    await once(server, 'listening');
    const close = async () => {
      if (closing) return;
      closing = true;
      const stopped = new Promise<void>((resolve) => server.close(() => resolve()));
      server.closeAllConnections();
      await Promise.all([stopped, context.close()]);
    };
    return {
      close,
      errors,
      stats: () => handle.evaluate((run) => run({ op: 'stats' })),
      remaining: () =>
        handle.evaluate(async (run) => {
          const result = await run({ op: 'remaining' });
          if (!('tracks' in result)) throw new Error('Unexpected local SFU link count');
          return result.tracks;
        }),
      inventory: () =>
        handle.evaluate(async (run) => {
          const result = await run({ op: 'inventory' });
          if (!('audioAllocations' in result)) throw new Error('Unexpected local SFU inventory');
          return result;
        }),
    };
  } catch (error) {
    await context.close();
    throw error;
  }
}
