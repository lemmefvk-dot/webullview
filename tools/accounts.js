'use strict';
const fs = require('fs');
const path = require('path');

const PRE = ['xX', '_', 'the', 'its', 'real', 'o', 'xx', 'wbf_', ''];
const ROOT = ['fox', 'wolf', 'bull', 'moon', 'trader', 'ape', 'gains', 'chart', 'candle', 'degen', 'hodl', 'whale', 'pump', 'dip', 'stonk', 'ticker', 'theta', 'delta', 'bags', 'green'];
const SUF = ['', '_', 'x', '_x', '_ttv', '_tv', '7', '99', '_gg', '420', '69'];
const pick = (a) => a[Math.floor(Math.random() * a.length)];
const ri = (a, b) => Math.floor(a + Math.random() * (b - a));

const n = +(process.argv[2] || 25);
const used = new Set();
const rows = ['username,password,email'];

for (let i = 0; i < n; i++) {
  let u;
  do { u = (pick(PRE) + pick(ROOT) + pick(SUF) + (Math.random() < 0.5 ? ri(1, 9999) : '')).replace(/[^a-zA-Z0-9_]/g, '').slice(0, 25); }
  while (u.length < 4 || used.has(u));
  used.add(u);
  const pw = Array.from({ length: 14 }, () => pick('abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789!@#$%'.split(''))).join('');
  const mail = u.toLowerCase().replace(/[^a-z0-9]/g, '') + '@' + pick(['gmail.com', 'proton.me', 'outlook.com', 'mail.com']);
  rows.push(`${u},${pw},${mail}`);
}

const out = path.join(__dirname, '..', 'data', `accounts-${Date.now()}.csv`);
fs.writeFileSync(out, rows.join('\n'));
console.log(`wrote ${n} accounts -> ${out}`);