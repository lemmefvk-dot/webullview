'use strict';
require('dotenv').config();
const fs = require('fs');
const path = require('path');
const readline = require('readline');
const { chromium } = require('playwright');

const DIR = path.join(__dirname, '..', 'data', 'accounts');
fs.mkdirSync(DIR, { recursive: true });

(async () => {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  const ask = (q) => new Promise((r) => rl.question(q, r));
  const name = (await ask('account username: ')).trim();
  if (!name) return rl.close();

  const browser = await chromium.launch({ headless: false });
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await ctx.newPage();
  await page.goto('https://www.twitch.tv/login');
  console.log('\nLog in as', name, 'in the window. Press Enter here when the stream is loaded.\n');
  await ask('');

  await page.goto(`https://www.twitch.tv/${process.env.CHANNEL || 'webullfox'}`);
  const out = path.join(DIR, `${name.toLowerCase()}.json`);
  await ctx.storageState({ path: out });
  console.log('saved', out);
  await browser.close();
  rl.close();
})();