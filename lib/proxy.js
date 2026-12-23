'use strict';
// accepts host:port | host:port:user:pass | http://user:pass@host:port
function parse(line) {
  const raw = String(line || '').trim();
  if (!raw) return null;
  if (raw.includes('://')) {
    const u = new URL(raw);
    return {
      server: `${u.protocol}//${u.hostname}:${u.port}`,
      username: u.username || undefined,
      password: u.password || undefined,
    };
  }
  const p = raw.split(':');
  if (p.length >= 4) return { server: `http://${p[0]}:${p[1]}`, username: p[2], password: p[3] };
  if (p.length === 2) return { server: `http://${p[0]}:${p[1]}` };
  return null;
}
module.exports = { parse };