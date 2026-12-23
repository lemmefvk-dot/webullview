'use strict';
const fs = require('fs');
const path = require('path');
const { EventEmitter } = require('events');
const { spawnBot } = require('./worker');

const DATA = path.join(__dirname, '..', 'data');

class Pool extends EventEmitter {
  constructor() {
    super();
    this.running = false;
    this.target = +process.env.TARGET || 100;
    this.ramp = +process.env.RAMP || 3;
    this.bots = new Map();
    this.nextId = 1;
    this.stats = { views: 0, peak: 0, follows: 0, chats: 0 };
    this.followers = [];
    this.logs = [];
    this.hist = [];
    this.timer = null;
  }

  get proxies() {
    const f = path.join(DATA, 'proxies.txt');
    if (!fs.existsSync(f)) return [];
    return fs.readFileSync(f, 'utf8').split('\n').map((l) => l.trim()).filter((l) => l && !l.startsWith('#'));
  }

  get accounts() {
    const dir = path.join(DATA, 'accounts');
    if (!fs.existsSync(dir)) return [];
    return fs.readdirSync(dir)
      .filter((f) => f.endsWith('.json'))
      .map((f) => ({ name: f.replace(/\.json$/, ''), statePath: path.join(dir, f) }));
  }

  log(msg, level = 'info') {
    const entry = { at: Date.now(), level, msg };
    this.logs.unshift(entry);
    if (this.logs.length > 200) this.logs.pop();
    this.emit('log', entry);
  }

  start() {
    if (this.running) return;
    this.running = true;
    this.log(`fleet started — target ${this.target}, ramp ${this.ramp}/s`);
    this.timer = setInterval(() => this.tick(), 1000);
  }

  stop() {
    this.running = false;
    clearInterval(this.timer);
    this.timer = null;
    for (const b of this.bots.values()) b.ctl.stop();
    this.log('fleet halted — draining', 'warn');
  }

  configure({ target, ramp }) {
    if (target != null) this.target = Math.max(0, +target);
    if (ramp != null) this.ramp = Math.max(1, +ramp);
    this.log(`config updated — target ${this.target}, ramp ${this.ramp}`);
  }

  tick() {
    const active = [...this.bots.values()].filter((b) => b.state === 'watching' || b.state === 'connecting').length;
    if (active < this.target) {
      const proxies = this.proxies;
      const accounts = this.accounts;
      for (let i = 0; i < Math.min(this.ramp, this.target - active); i++) {
        const id = this.nextId++;
        const account = accounts.length ? accounts[id % accounts.length] : null;
        const proxy = proxies.length ? proxies[id % proxies.length] : null;
        const bot = { id, account: account?.name || null, proxy, state: 'connecting', started: Date.now() };

        const { ctl, done, getState } = null || (() => {
          const r = spawnBot(
            { id, account: account?.name, proxy, statePath: account?.statePath },
            {
              onWatching: (bid) => { const b = this.bots.get(bid); if (b) { b.state = 'watching'; this.stats.views++; } },
              onFollow: (acc, px) => {
                this.stats.follows++;
                this.followers.push({ account: acc, proxy: px || 'local', at: new Date().toISOString() });
                this.log(`follow — ${acc} via ${px || 'local'}`, 'good');
                this.emit('follow', this.followers[this.followers.length - 1]);
              },
              onChat: (acc) => { this.stats.chats++; this.emit('chat', { account: acc, at: Date.now() }); },
              onReload: (bid) => this.log(`reload — bot ${bid}`),
              onError: (bid, msg) => this.log(`bot ${bid} failed: ${msg}`, 'error'),
              onEnd: (bid) => { this.bots.delete(bid); },
            }
          );
          return { ctl: r.ctl, done: r.done, getState: r.getState };
        })();

        bot.ctl = ctl;
        this.bots.set(id, bot);
        const iv = setInterval(() => {
          const b = this.bots.get(id);
          if (!b) return clearInterval(iv);
          b.state = getState();
        }, 1500);
        done.finally(() => clearInterval(iv));
      }
    }

    const viewers = [...this.bots.values()].filter((b) => b.state === 'watching').length;
    if (viewers > this.stats.peak) this.stats.peak = viewers;
    this.hist.push({ t: Date.now(), v: viewers });
    if (this.hist.length > 240) this.hist.shift();
  }

  snapshot() {
    return {
      running: this.running,
      target: this.target,
      ramp: this.ramp,
      stats: { ...this.stats, viewers: [...this.bots.values()].filter((b) => b.state === 'watching').length },
      hist: this.hist.slice(-120),
      bots: [...this.bots.values()].slice(-40).reverse().map((b) => ({
        id: b.id, account: b.account || `anon-${b.id}`, proxy: b.proxy || 'local',
        state: b.state, watched: Math.floor((Date.now() - b.started) / 1000),
      })),
      followers: this.followers.slice(-50).reverse(),
      logs: this.logs.slice(0, 40),
      proxies: this.proxies.length,
      accounts: this.accounts.length,
    };
  }
}

module.exports = new Pool();