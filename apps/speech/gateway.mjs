import { failure, handler, reply, TYPE } from './http.mjs';

const JSON_TYPE = 'application/json';
const JSON_LIMIT = 65536;
const KINDS = ['work', 'done', 'pending', 'next', 'help'];
const RECAP_KINDS = [...KINDS, 'important'];
const OPS = ['new', 'done', 'progress', 'blocked', 'help', 'due', 'assign', 'reopen', 'cancel'];
const STAGES = ['', 'backlog', 'todo', 'doing', 'review', 'done'];
const VERDICTS = ['ok', 'maybe', 'no'];
const FORMATS = [undefined, 'recap', 'tasks'];
// Mirror the bridge's independent limits per Worker isolate. The bridge enforces the global caps.
const MAX_AUDIO = 32;
const MAX_SUMMARIES = 2;

async function readJson(message) {
  const length = message.headers.get('content-length');
  if (!message.body || (length !== null && (!/^\d+$/.test(length) || Number(length) > JSON_LIMIT))) {
    await message.body?.cancel();
    throw Error('size');
  }
  const buf = new Uint8Array(JSON_LIMIT);
  let offset = 0;
  for await (const bytes of message.body) {
    if (offset + bytes.byteLength > JSON_LIMIT) throw Error('size');
    buf.set(bytes, offset);
    offset += bytes.byteLength;
  }
  // A compressed upstream response may advertise the size before automatic decoding.
  if (length !== null && !message.headers.has('content-encoding') && Number(length) !== offset) throw Error('size');
  return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(buf.subarray(0, offset)));
}

function clipsOf(data) {
  if (!Array.isArray(data?.clips) || !data.clips.length || data.clips.length > 96) return null;
  const clips = [];
  let total = 0;
  for (const c of data.clips) {
    if (
      !c ||
      c.id !== clips.length + 1 ||
      !Number.isInteger(c.speaker) ||
      c.speaker < 1 ||
      c.speaker > 96 ||
      typeof c.text !== 'string' ||
      c.text.length > 500 ||
      !c.text.trim()
    )
      return null;
    total += c.text.length;
    if (total > 12000) return null;
    clips.push({ id: c.id, speaker: c.speaker, text: c.text });
  }
  return clips;
}

const phrase = (text, max, empty = false) =>
  typeof text === 'string' &&
  text.length <= max &&
  (empty || !!text.trim()) &&
  !/[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}]/u.test(text);
const ordinals = (ids, max, count) =>
  Array.isArray(ids) &&
  ids.length <= max &&
  new Set(ids).size === ids.length &&
  ids.every((id) => Number.isInteger(id) && id >= 1 && id <= count);

// Changes to a task board need the first names of the people and the titles of the cards, both as numbers.
// Every speaker is one of those people.
function boardOf(data, clips) {
  const { people, cards } = data;
  if (!Array.isArray(people) || !people.length || people.length > 64 || !Array.isArray(cards) || cards.length > 60)
    return null;
  if (!people.every((p, i) => p?.id === i + 1 && phrase(p.name, 40))) return null;
  if (!clips.every((c) => c.speaker <= people.length)) return null;
  if (
    !cards.every(
      (c, i) =>
        c?.id === i + 1 &&
        phrase(c.title, 100) &&
        ordinals(c.who, 8, people.length) &&
        STAGES.includes(c.stage) &&
        typeof c.due === 'string' &&
        /^(\d{4}-\d\d-\d\d)?$/.test(c.due),
    )
  )
    return null;
  return {
    people: people.map(({ id, name }) => ({ id, name })),
    cards: cards.map(({ id, title, who, stage, due }) => ({ id, title, who, stage, due })),
  };
}

const skippedOf = (result, clips) => {
  const skipped = result.skipped === undefined ? [] : result.skipped;
  return ordinals(skipped, clips.length, clips.length) && !(skipped.length && !result.partial) ? skipped : null;
};

// Proposals only. The application checks every one against the words it cites before a card changes.
function tasksReply(result, clips, { people, cards }) {
  if (!Array.isArray(result?.tasks) || result.tasks.length > 40 || typeof result.partial !== 'boolean')
    return failure(503);
  const skipped = skippedOf(result, clips);
  if (!skipped) return failure(503);
  const tasks = [];
  for (const { clips: refs, op, card, name, who, title, text, due, stage, verdict } of result.tasks) {
    if (
      !ordinals(refs, 6, clips.length) ||
      !refs.length ||
      refs.some((id) => skipped.includes(id)) ||
      !OPS.includes(op) ||
      !Number.isInteger(card) ||
      card < 0 ||
      card > cards.length ||
      (op === 'new') !== (card === 0) ||
      !phrase(name, 40, true) ||
      !ordinals(who, 4, people.length) ||
      !phrase(title, 120, op !== 'new') ||
      !phrase(text, 240) ||
      !phrase(due, 60, true) ||
      !STAGES.includes(stage) ||
      !VERDICTS.includes(verdict)
    )
      return failure(503);
    tasks.push({ clips: refs, op, card, name, who, title, text, due, stage, verdict });
  }
  return reply({ tasks, partial: result.partial, ...(skipped.length && { skipped }) });
}

// Recaps may paraphrase. Each point must cite one microphone in this request.
// Only the application knows the member corresponding to that microphone.
function recapReply(result, clips) {
  if (!Array.isArray(result?.recap) || result.recap.length > 48 || typeof result.partial !== 'boolean')
    return failure(503);
  const skipped = skippedOf(result, clips);
  if (!skipped) return failure(503);
  const recap = [];
  for (const { clips: refs, kind, text } of result.recap) {
    if (
      !Array.isArray(refs) ||
      !refs.length ||
      refs.length > 6 ||
      new Set(refs).size !== refs.length ||
      !refs.every((id) => Number.isInteger(id) && id >= 1 && id <= clips.length && !skipped.includes(id)) ||
      !refs.every((id) => clips[id - 1].speaker === clips[refs[0] - 1].speaker) ||
      !RECAP_KINDS.includes(kind) ||
      typeof text !== 'string' ||
      !text.trim() ||
      text.length > 180 ||
      /[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}]/u.test(text)
    )
      return failure(503);
    recap.push({ clips: refs, kind, text });
  }
  const edits = [];
  if (result.edits !== undefined) {
    if (!Array.isArray(result.edits) || result.edits.length > 96) return failure(503);
    for (const { clip, alias, term } of result.edits) {
      if (
        !Number.isInteger(clip) ||
        skipped.includes(clip) ||
        ![alias, term].every((s) => typeof s === 'string' && s.length > 0 && s.length <= 40 && !/[\p{C}]/u.test(s)) ||
        !clips[clip - 1]?.text.includes(alias)
      )
        return failure(503);
      edits.push({ clip, alias, term });
    }
  }
  return reply({ recap, partial: result.partial, ...(edits.length && { edits }), ...(skipped.length && { skipped }) });
}

// Credentials, destination and requests originate solely in the private speech service.
export function gateway(send = fetch) {
  let audio = 0;
  let summaries = 0;
  return async function route(request, env) {
    const { pathname, search } = new URL(request.url);
    const fallback = (req) => env.SPEECH.getByName('shared').fetch(req);
    const summary = pathname === '/summarize';
    if (search) return failure(404);
    if (pathname === '/health' && request.method === 'GET') return fallback(request);
    if (!summary && pathname !== '/transcribe') return failure(404);
    const configured =
      /^https:\/\/[a-z0-9.-]+\/internal\/tangwong\/v1$/.test(env.ASR_GATEWAY_URL ?? '') &&
      typeof env.ASR_GATEWAY_TOKEN === 'string' &&
      /^[!-~]{64,}$/.test(env.ASR_GATEWAY_TOKEN);
    async function post(body, type, ms) {
      const response = await send(env.ASR_GATEWAY_URL + pathname, {
        method: 'POST',
        redirect: 'manual',
        headers: {
          'Content-Type': type,
          'User-Agent': 'TangWong-Speech/1.0',
          Authorization: `Bearer ${env.ASR_GATEWAY_TOKEN}`,
        },
        body,
        signal: AbortSignal.timeout(ms),
      });
      if (
        response.status !== 200 ||
        response.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== JSON_TYPE
      ) {
        await response.body?.cancel();
        throw Error('unavailable');
      }
      return readJson(response);
    }
    if (summary) {
      if (
        request.method !== 'POST' ||
        request.headers.get('content-type') !== JSON_TYPE ||
        request.headers.has('content-encoding')
      )
        return failure(400);
      if (!configured) return failure(503);
      if (summaries >= MAX_SUMMARIES) return failure(429);
      summaries++;
      try {
        const data = await readJson(request).catch(() => null);
        const clips = clipsOf(data);
        if (!clips || !FORMATS.includes(data.format)) return failure(400);
        if (data.format === 'tasks') {
          const board = boardOf(data, clips);
          if (!board) return failure(400);
          // Nobody waits in front of this answer, and it is a longer one.
          const result = await post(JSON.stringify({ clips, format: 'tasks', ...board }), JSON_TYPE, 57000);
          return tasksReply(result, clips, board);
        }
        const result = await post(JSON.stringify({ clips, format: data.format }), JSON_TYPE, 38000);
        if (data.format === 'recap') return recapReply(result, clips);
        if (!Array.isArray(result?.points) || result.points.length > 48) return failure(503);
        // Legacy callers only accept verbatim excerpts.
        const points = [];
        for (const { clip, kind, text } of result.points) {
          if (
            !Number.isInteger(clip) ||
            !KINDS.includes(kind) ||
            typeof text !== 'string' ||
            !text.trim() ||
            text.length > 180 ||
            !clips[clip - 1]?.text.includes(text)
          )
            return failure(503);
          points.push({ clip, kind, text });
        }
        return reply({ points });
      } catch {
        return failure(503);
      } finally {
        summaries--;
      }
    }
    // During a staggered rollout previous Worker versions continue using their original provider.
    // If at capacity, hand off the untouched stream to the independently bounded Paxa container.
    if (!configured || request.headers.get('X-Speech-Engine') !== 'gpu-v1' || audio >= MAX_AUDIO)
      return fallback(request);
    audio++;
    try {
      return await handler(async (pcm) => {
        try {
          const result = await post(pcm, TYPE, 6500);
          if (typeof result?.text === 'string' && result.text.length <= 500) {
            // Private binding only. The release probe must distinguish a GPU result from a successful fallback.
            const response = reply({ text: result.text });
            response.headers.set('X-Speech-Engine', 'gpu-v1');
            return response;
          }
        } catch {
          /* A busy, unavailable or malformed upstream must not interrupt the call. */
        }
        return fallback(
          new Request('https://speech.internal/transcribe', {
            method: 'POST',
            headers: { 'Content-Type': TYPE },
            body: pcm,
          }),
        );
      })(request);
    } finally {
      audio--;
    }
  };
}
