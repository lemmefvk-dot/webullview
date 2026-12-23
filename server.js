'use strict';
require('dotenv').config();
const path = require('path');
const express = require('express');
const { WebSocketServer } = require('ws');
const pool = require('./lib/pool');
const { closeBrowser } = require('./lib/worker');

const app = express();
app.use(express.json({ limit: '5mb' }));
app.use(express.static(path.join(__dirname, 'public')));

app.get('/api/state', (req, res) => res.json(pool.snapshot()));
app.post('/api/start', (req, res) => { pool.start(); res.json({ ok: true }); });
app.post('/api/stop', (req, res) => { pool.stop(); res.json({ ok: true }); });
app.post('/api/config', (req, res) => { pool.configure(req.body); res.json({ ok: true }); });

app.get('/api/followers.csv', (req, res) => {
  const rows = ['account,proxy,followed_at', ...pool.followers.map((f) => `${f.account},${f.proxy},${f.at}`)];
  res.type('text/csv').attachment('followers.csv').send(rows.join('\n'));
});

const server = app.listen(process.env.PORT || 8787, () => {
  console.log(`dashboard: http://localhost:${process.env.PORT || 8787}`);
});

const wss = new WebSocketServer({ server, path: '/ws' });
wss.on('connection', (ws) => {
  const push = () => { if (ws.readyState === 1) ws.send(JSON.stringify({ type: 'state', data: pool.snapshot() })); };
  push();
  const iv = setInterval(push, 1000);
  ws.on('close', () => clearInterval(iv));
});
pool.on('log', (e) => wss.clients.forEach((c) => c.readyState === 1 && c.send(JSON.stringify({ type: 'log', data: e }))));
pool.on('follow', (f) => wss.clients.forEach((c) => c.readyState === 1 && c.send(JSON.stringify({ type: 'follow', data: f }))));

process.on('SIGINT', async () => { pool.stop(); await closeBrowser(); process.exit(0); });