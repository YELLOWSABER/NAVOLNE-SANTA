const webOrigin = 'https://yellowsaber.github.io';
const sessionLifetime = 6 * 60 * 60 * 1000;
const attemptWindow = 10 * 60 * 1000;
const maxAttempts = 20;
const encoder = new TextEncoder();

function hex(bytes) {
  return Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
}

async function digest(value) {
  return hex(new Uint8Array(await crypto.subtle.digest('SHA-256', encoder.encode(value))));
}

async function readCode(request) {
  const reader = request.body?.getReader();
  if (!reader) return null;
  const decoder = new TextDecoder();
  let text = '';
  let length = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    length += value.byteLength;
    if (length > 512) {
      await reader.cancel();
      return null;
    }
    text += decoder.decode(value, { stream: true });
  }
  try {
    const { code } = JSON.parse(text + decoder.decode());
    return typeof code === 'string' && /^\d{4}$/.test(code) ? code : null;
  } catch { return null; }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const origin = request.headers.get('Origin');
    const headers = new Headers({
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      'Vary': 'Origin'
    });
    const reply = (status, data, extra = {}) => {
      const responseHeaders = new Headers(headers);
      for (const [key, value] of Object.entries(extra)) responseHeaders.set(key, value);
      return Response.json(data, { status, headers: responseHeaders });
    };

    if (origin && origin !== webOrigin && origin !== url.origin) return reply(403, {});
    if (origin) headers.set('Access-Control-Allow-Origin', origin);
    const action = url.pathname;
    if (!['/api/unlock', '/api/reveal', '/api/close'].includes(action)) return reply(404, {});
    if (request.method === 'OPTIONS') {
      headers.set('Access-Control-Allow-Methods', 'POST');
      headers.set('Access-Control-Allow-Headers', 'authorization, content-type');
      headers.set('Access-Control-Max-Age', '600');
      return new Response(null, { status: 204, headers });
    }
    if (request.method !== 'POST') return reply(405, {});

    try {
      const event = JSON.parse(env.SANTA_EVENT);
      const db = env.DB;
      const now = Date.now();
      const ticket = /^Bearer ([0-9a-f]{48})$/.exec(request.headers.get('Authorization') || '')?.[1];
      const ticketHash = ticket ? await digest(ticket) : null;

      if (action === '/api/close') {
        if (ticketHash) await db.prepare('DELETE FROM santa_sessions WHERE ticket_hash = ?').bind(ticketHash).run();
        return reply(200, { ok: true });
      }

      if (action === '/api/reveal') {
        const session = ticketHash && await db.prepare('SELECT person_id FROM santa_sessions WHERE ticket_hash = ? AND expires_at > ?')
          .bind(ticketHash, now).first();
        const person = session && event.find(row => row.id === session.person_id);
        if (!person) return reply(401, { error: 'Введи свой код ещё раз.' });
        return reply(200, { recipients: person.recipients });
      }

      const code = await readCode(request);
      if (!code) return reply(400, { error: 'Проверь четыре цифры кода.' });

      // Reserve an attempt atomically. Successful entries give the slot back.
      const window = Math.floor(now / attemptWindow);
      const address = request.headers.get('CF-Connecting-IP') || 'unknown';
      const addressKey = await digest(address + '/' + window);
      const attempt = await db.prepare(
        'INSERT INTO santa_attempts (address_key, time_window, count) VALUES (?, ?, 1) ' +
        'ON CONFLICT (address_key) DO UPDATE SET count = MIN(count + 1, ?) RETURNING count'
      ).bind(addressKey, window, maxAttempts + 1).first();
      if (attempt.count > maxAttempts) {
        const retryAfter = String(Math.ceil(((window + 1) * attemptWindow - now) / 1000));
        return reply(429, { error: 'Слишком много попыток. Попробуй через несколько минут.' }, { 'Retry-After': retryAfter });
      }
      const person = event.find(row => row.code === code);
      if (!person) return reply(403, { error: 'Код не подошёл. Проверь четыре цифры.' });

      const newTicket = hex(crypto.getRandomValues(new Uint8Array(24)));
      const statements = [
        db.prepare('UPDATE santa_attempts SET count = count - 1 WHERE address_key = ? AND count > 0').bind(addressKey),
        db.prepare('INSERT INTO santa_sessions (ticket_hash, person_id, expires_at) VALUES (?, ?, ?)').bind(await digest(newTicket), person.id, now + sessionLifetime),
        db.prepare('DELETE FROM santa_sessions WHERE expires_at <= ?').bind(now),
        db.prepare('DELETE FROM santa_attempts WHERE time_window < ?').bind(window - 1)
      ];
      if (ticketHash) statements.push(db.prepare('DELETE FROM santa_sessions WHERE ticket_hash = ?').bind(ticketHash));
      await db.batch(statements);
      return reply(200, { name: person.name, ticket: newTicket });
    } catch {
      return reply(503, { error: 'Сервис временно недоступен. Попробуй ещё раз.' });
    }
  }
};
