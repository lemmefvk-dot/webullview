'use strict';
const fs = require('fs');
const { chromium } = require('playwright');
const { parse } = require('./proxy');

const CHANNEL = process.env.CHANNEL || 'webullfox';
const HEADLESS = process.env.HEADLESS !== 'false';

const UAS = [
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36',
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/129.0.0.0 Safari/537.36',
];
const TZ = ['America/New_York', 'America/Chicago', 'Europe/London', 'Europe/Berlin', 'America/Los_Angeles'];

const CHAT_LINES = [
  'W stream', 'this is insane', 'chat is moving', 'lets goooo', 'clip it', 'o7',
  'yo', 'how long you been live', 'big W', 'actually goated', 'this aged well',
  'holding through this dip', 'wait for the retest', 'respect the risk management',
  'not financial advice obviously', 'joined last week, up already',
];

const rnd = (a, b) => a + Math.random() * (b - a);
const ri = (a, b) => Math.floor(rnd(a, b + 1));
const pick = (a) => a[Math.floor(Math.random() * a.length)];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let browser = null;
async function getBrowser() {
  if (!browser || !browser.isConnected()) {
    browser = await chromium.launch({
      headless: HEADLESS,
      args: [
        '--mute-audio',
        '--autoplay-policy=no-user-gesture-required',
        '--disable-blink-features=AutomationControlled',
        '--no-sandbox',
        '--disable-dev-shm-usage',
      ],
    });
  }
  return browser;
}
async function closeBrowser() {
  if (browser) { await browser.close().catch(() => {}); browser = null; }
}

async function ensurePlaying(page) {
  try {
    await page.evaluate(() => {
      const v = document.querySelector('video');
      if (v && v.paused) { v.muted = true; v.play().catch(() => {}); }
    });
  } catch {}
  for (const sel of ['button[data-a-target="player-overlay-play-button"]', '.video-player__overlay']) {
    try { await page.click(sel, { timeout: 1200 }); return; } catch {}
  }
}

async function tryFollow(page) {
  try {
    const btn = page.locator('button[data-a-target="follow-button"]').first();
    if (!(await btn.count())) return false;
    const label = ((await btn.textContent()) || '').trim().toLowerCase();
    if (label.includes('following') || label.includes('unfollow')) return false;
    await btn.click({ timeout: 4000 });
    await sleep(1200);
    const after = ((await btn.textContent()) || '').toLowerCase();
    return after.includes('following');
  } catch { return false; }
}

async function tryChat(page, text) {
  try {
    const box = page.locator('div[data-a-target="chat-input"]').first();
    if (!(await box.count())) return false;
    await box.click({ timeout: 3000 });
    await page.keyboard.type(text, { delay: ri(30, 90) });
    await page.keyboard.press('Enter');
    return true;
  } catch { return false; }
}

/**
 * One bot lifecycle. Returns { stop } immediately; resolves the promise when it ends.
 */
async function spawnBot(job, hooks = {}) {
  const cfg = {
    watchMin: (+process.env.WATCH_MIN || 25) * 60000,
    watchMax: (+process.env.WATCH_MAX || 75) * 60000,
    followChance: +(process.env.FOLLOW_CHANCE || 0.3),
    chatChance: +(process.env.CHAT_CHANCE || 0.1),
    reloadChance: +(process.env.RELOAD_CHANCE || 0.08),
  };
  let stopped = false;
  let ctx = null;
  let state = 'connecting';

  const ctl = { stop: () => { stopped = true; } };

  const run = async () => {
    try {
      const b = await getBrowser();
      ctx = await b.newContext({
        proxy: job.proxy ? parse(job.proxy) : undefined,
        userAgent: job.ua || pick(UAS),
        viewport: { width: 1280 + ri(-80, 80), height: 720 + ri(-40, 40) },
        storageState: job.statePath && fs.existsSync(job.statePath) ? job.statePath : undefined,
        locale: 'en-US',
        timezoneId: pick(TZ),
      });
      await ctx.addInitScript(() => {
        Object.defineProperty(navigator, 'webdriver', { get: () => undefined });
      });

      const page = await ctx.newPage();
      page.on('crash', () => { state = 'crashed'; });

      await page.goto(`https://www.twitch.tv/${CHANNEL}`, {
        waitUntil: 'domcontentloaded',
        timeout: 60000,
      });
      await sleep(ri(4000, 9000));
      await ensurePlaying(page);

      state = 'watching';
      hooks.onWatching?.(job.id);

      if (job.account && Math.random() < cfg.followChance) {
        if (await tryFollow(page)) hooks.onFollow?.(job.account, job.proxy);
        await sleep(ri(800, 2500));
      }

      const deadline = Date.now() + rnd(cfg.watchMin, cfg.watchMax);
      let nextChat = Date.now() + ri(20000, 90000);
      let nextCheck = Date.now() + ri(20000, 40000);

      while (!stopped && Date.now() < deadline) {
        await sleep(2000);

        if (Date.now() > nextCheck) {
          nextCheck = Date.now() + ri(20000, 45000);
          await ensurePlaying(page);
          try {
            await page.mouse.move(ri(60, 1000), ri(60, 600));
            if (Math.random() < 0.25) await page.mouse.wheel(0, ri(-200, 200));
          } catch {}
          if (Math.random() < cfg.reloadChance) {
            try {
              await page.reload({ waitUntil: 'domcontentloaded', timeout: 45000 });
              await sleep(ri(3000, 7000));
              await ensurePlaying(page);
              hooks.onReload?.(job.id);
            } catch {}
          }
        }

        if (job.account && Date.now() > nextChat) {
          nextChat = Date.now() + ri(60000, 240000);
          if (Math.random() < cfg.chatChance * 3) {
            if (await tryChat(page, pick(CHAT_LINES))) hooks.onChat?.(job.account, job.proxy);
          }
        }
      }
    } catch (err) {
      state = 'failed';
      hooks.onError?.(job.id, err.message);
    } finally {
      try { await ctx?.close(); } catch {}
      hooks.onEnd?.(job.id, state);
    }
  };

  const done = run();
  return { ctl, done, getState: () => state };
}

module.exports = { spawnBot, closeBrowser, CHANNEL };