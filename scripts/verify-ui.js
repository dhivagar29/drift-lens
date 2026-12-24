#!/usr/bin/env node
/**
 * Headless browser check for a served Drift Lens build.
 *
 * Drives the system Google Chrome over the Chrome DevTools Protocol using Node 22's
 * built-in WebSocket and fetch, so it needs no browser-automation dependency.
 *
 * Usage:
 *   npm run preview -- --port 4173 --strictPort   # in another shell
 *   npm run verify:ui                              # or: node scripts/verify-ui.js [options]
 *
 * Options (or environment variables):
 *   --url <url>      App URL               (VERIFY_UI_URL, default http://localhost:4173/)
 *   --out <dir>      Screenshot directory  (VERIFY_UI_OUT, default ./verify-output)
 *   --chrome <path>  Chrome binary         (CHROME_PATH,   default /usr/bin/google-chrome)
 *
 * Prints one PASS/FAIL line per check and exits 1 if any check fails.
 */
import { spawn } from 'node:child_process';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';

const { values: args } = parseArgs({
  options: {
    url: { type: 'string', default: process.env.VERIFY_UI_URL ?? 'http://localhost:4173/' },
    out: { type: 'string', default: process.env.VERIFY_UI_OUT ?? 'verify-output' },
    chrome: { type: 'string', default: process.env.CHROME_PATH ?? '/usr/bin/google-chrome' },
  },
});

const APP_URL = args.url;
const OUT_DIR = resolve(args.out);
const DESKTOP = { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false };
const MOBILE = { width: 390, height: 844, deviceScaleFactor: 2, mobile: true };
const SECOND_SCENARIO = { id: 'public-bucket-incident', title: 'Public bucket incident' };
const TIMEOUT_MS = 10_000;

const require = createRequire(import.meta.url);
const AXE_SOURCE = readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8');

// ---------------------------------------------------------------------------------------
// Results

const results = [];
function record(name, ok, detail = '') {
  results.push({ name, ok });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ` - ${detail}` : ''}`);
}

/** Runs one check; a thrown error (timeout, missing element) is a failure, not a crash. */
async function check(name, fn) {
  try {
    const detail = await fn();
    record(name, true, detail ?? '');
  } catch (error) {
    record(name, false, error instanceof Error ? error.message : String(error));
  }
}

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

// ---------------------------------------------------------------------------------------
// Chrome and a minimal CDP client

function launchChrome(profileDir) {
  const chrome = spawn(
    args.chrome,
    [
      '--headless=new',
      '--remote-debugging-port=0',
      `--user-data-dir=${profileDir}`,
      '--no-first-run',
      '--no-default-browser-check',
      '--disable-gpu',
      '--disable-extensions',
      '--disable-background-networking',
      '--disable-sync',
      '--mute-audio',
      'about:blank',
    ],
    { stdio: ['ignore', 'ignore', 'pipe'], detached: true },
  );
  // Never leave Chrome running if this script exits early or is interrupted.
  process.once('exit', () => {
    try {
      process.kill(-chrome.pid, 'SIGKILL');
    } catch {
      // Already gone.
    }
  });
  for (const signal of ['SIGINT', 'SIGTERM']) {
    process.once(signal, () => process.exit(130));
  }
  const endpoint = new Promise((resolveEndpoint, reject) => {
    let stderr = '';
    const timer = setTimeout(() => {
      reject(new Error(`Chrome did not start within ${TIMEOUT_MS}ms:\n${stderr}`));
    }, TIMEOUT_MS);
    chrome.stderr.on('data', (chunk) => {
      stderr += String(chunk);
      const match = /DevTools listening on (ws:\/\/\S+)/.exec(stderr);
      if (match) {
        clearTimeout(timer);
        resolveEndpoint(match[1]);
      }
    });
    chrome.on('error', (error) => {
      clearTimeout(timer);
      reject(error);
    });
    chrome.on('exit', (code) => {
      clearTimeout(timer);
      reject(new Error(`Chrome exited early (code ${code}):\n${stderr}`));
    });
  });
  return { chrome, endpoint };
}

class Cdp {
  #socket;
  #nextId = 1;
  #pending = new Map();
  #listeners = new Set();

  static connect(url) {
    return new Promise((resolveCdp, reject) => {
      const socket = new WebSocket(url);
      socket.addEventListener('open', () => {
        resolveCdp(new Cdp(socket));
      });
      socket.addEventListener('error', () => {
        reject(new Error(`Could not connect to ${url}`));
      });
    });
  }

  constructor(socket) {
    this.#socket = socket;
    socket.addEventListener('message', (event) => {
      const message = JSON.parse(String(event.data));
      if (message.id !== undefined) {
        const pending = this.#pending.get(message.id);
        if (!pending) return;
        this.#pending.delete(message.id);
        if (message.error) pending.reject(new Error(`${pending.method}: ${message.error.message}`));
        else pending.resolve(message.result);
      } else {
        for (const listener of this.#listeners) listener(message);
      }
    });
  }

  send(method, params = {}, sessionId) {
    const id = this.#nextId++;
    this.#socket.send(JSON.stringify({ id, method, params, sessionId }));
    return new Promise((resolveSend, reject) => {
      this.#pending.set(id, { resolve: resolveSend, reject, method });
    });
  }

  onEvent(listener) {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  }

  close() {
    this.#socket.close();
  }
}

/** A page session with the handful of helpers the checks need. */
class Page {
  constructor(cdp, sessionId) {
    this.cdp = cdp;
    this.sessionId = sessionId;
  }

  send(method, params) {
    return this.cdp.send(method, params, this.sessionId);
  }

  waitForEvent(method, timeout = TIMEOUT_MS) {
    return new Promise((resolveEvent, reject) => {
      const timer = setTimeout(() => {
        stop();
        reject(new Error(`Timed out waiting for ${method}`));
      }, timeout);
      const stop = this.cdp.onEvent((message) => {
        if (message.sessionId === this.sessionId && message.method === method) {
          clearTimeout(timer);
          stop();
          resolveEvent(message.params);
        }
      });
    });
  }

  /** Evaluates an expression (awaiting promises) and returns its JSON value. */
  async eval(expression) {
    const { result, exceptionDetails } = await this.send('Runtime.evaluate', {
      expression,
      awaitPromise: true,
      returnByValue: true,
    });
    if (exceptionDetails) {
      throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
    }
    return result.value;
  }

  /** Polls an expression until it is truthy; returns its value (so return JSON, not nodes). */
  async waitFor(expression, description, timeout = TIMEOUT_MS) {
    const deadline = Date.now() + timeout;
    for (;;) {
      const value = await this.eval(expression).catch(() => undefined);
      if (value) return value;
      if (Date.now() > deadline) throw new Error(`Timed out waiting for ${description}`);
      await new Promise((r) => setTimeout(r, 100));
    }
  }

  /** Waits for running CSS animations and transitions to finish, then for two frames. */
  async settle() {
    // Capped so an infinite animation cannot hang the run.
    await this.eval(`Promise.race([
      Promise.all(document.getAnimations().map((a) => a.finished.catch(() => undefined))),
      new Promise((r) => setTimeout(r, 3000)),
    ]).then(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))`);
  }

  async goto(url) {
    const loaded = this.waitForEvent('Page.loadEventFired');
    await this.send('Page.navigate', { url });
    await loaded;
  }

  async setViewport({ width, height, deviceScaleFactor, mobile }) {
    await this.send('Emulation.setDeviceMetricsOverride', {
      width,
      height,
      deviceScaleFactor,
      mobile,
    });
    await this.send('Emulation.setTouchEmulationEnabled', { enabled: mobile });
  }

  async setColorScheme(scheme) {
    await this.send('Emulation.setEmulatedMedia', {
      features: [{ name: 'prefers-color-scheme', value: scheme }],
    });
  }

  /** A real mouse click (or tap on touch viewports) at the centre of the element. */
  async click(selector) {
    const box = await this.eval(`(() => {
      const el = document.querySelector(${JSON.stringify(selector)});
      if (!el) return null;
      el.scrollIntoView({ block: 'center' });
      const r = el.getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    })()`);
    assert(box, `No element matches ${selector}`);
    for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased']) {
      await this.send('Input.dispatchMouseEvent', {
        type,
        x: box.x,
        y: box.y,
        button: 'left',
        clickCount: type === 'mouseMoved' ? 0 : 1,
      });
    }
  }

  async screenshot(file, fullPage = false) {
    await this.settle();
    const { data } = await this.send('Page.captureScreenshot', {
      format: 'png',
      captureBeyondViewport: fullPage,
    });
    const path = join(OUT_DIR, file);
    writeFileSync(path, Buffer.from(data, 'base64'));
    return path;
  }

  /**
   * Injects axe-core (once per document), runs every default rule on the whole page with no
   * rules disabled, and returns a summary. Throws (fails the check) on any violation.
   */
  async axe() {
    await this.settle();
    await this.eval(`window.axe ? true : (() => { ${AXE_SOURCE}; return true; })()`);
    const { violations, passed, incomplete } = await this
      .eval(`axe.run(document, { resultTypes: ['violations'] }).then((r) => ({
        passed: r.passes.length,
        incomplete: r.incomplete.map((i) => i.id),
        violations: r.violations.map((v) => ({
          id: v.id,
          impact: v.impact,
          help: v.help,
          targets: v.nodes.slice(0, 5).map((n) => n.target.join(' ')),
          count: v.nodes.length,
        })),
      }))`);
    const details = violations
      .map((v) => `\n      ${v.id} [${v.impact}] ${v.help} (${v.count}): ${v.targets.join(', ')}`)
      .join('');
    assert(violations.length === 0, `${violations.length} violation(s)${details}`);
    const review = incomplete.length > 0 ? `; needs manual review: ${incomplete.join(', ')}` : '';
    return `0 violations, ${passed} rules passed${review}`;
  }
}

// ---------------------------------------------------------------------------------------
// Checks

async function run(page) {
  const problems = [];
  page.cdp.onEvent((message) => {
    if (message.sessionId !== page.sessionId) return;
    const { method, params } = message;
    if (method === 'Runtime.exceptionThrown') {
      problems.push(
        `page error: ${params.exceptionDetails.exception?.description ?? params.exceptionDetails.text}`,
      );
    } else if (method === 'Runtime.consoleAPICalled' && ['error', 'assert'].includes(params.type)) {
      problems.push(
        `console.${params.type}: ${params.args.map((a) => a.value ?? a.description).join(' ')}`,
      );
    } else if (method === 'Log.entryAdded' && params.entry.level === 'error') {
      problems.push(`log: ${params.entry.text}${params.entry.url ? ` (${params.entry.url})` : ''}`);
    }
  });
  await Promise.all([
    page.send('Page.enable'),
    page.send('Runtime.enable'),
    page.send('Log.enable'),
  ]);

  // Desktop -----------------------------------------------------------------------------
  await page.setViewport(DESKTOP);
  await page.setColorScheme('light');

  await check('desktop: page loads with title and h1', async () => {
    await page.goto(APP_URL);
    const h1 = await page.waitFor(
      `document.querySelector('h1#scenario-title')?.textContent.trim()`,
      'the scenario h1',
    );
    const title = await page.eval('document.title');
    assert(/Drift Lens/.test(title), `unexpected document title "${title}"`);
    await page.waitFor(
      `document.querySelectorAll('[role=listbox] [role=option]').length > 0`,
      'resource options',
    );
    return `title "${title}", h1 "${h1}"`;
  });

  await check('desktop: scenario switcher changes brief and URL hash', async () => {
    const before = await page.eval(`document.querySelector('h1#scenario-title').textContent`);
    await page.eval(`(() => {
      const select = document.querySelector('#scenario-select');
      select.focus();
      select.value = ${JSON.stringify(SECOND_SCENARIO.id)};
      select.dispatchEvent(new Event('change', { bubbles: true }));
    })()`);
    await page.waitFor(
      `document.querySelector('h1#scenario-title').textContent === ${JSON.stringify(SECOND_SCENARIO.title)}`,
      `h1 to read "${SECOND_SCENARIO.title}"`,
    );
    const hash = await page.waitFor(
      `location.hash.includes('scenario=${SECOND_SCENARIO.id}') && location.hash`,
      'the URL hash to record the scenario',
    );
    const eyebrow = await page.eval(`document.querySelector('.brief .eyebrow').textContent`);
    assert(eyebrow.includes('Scenario 2 of'), `eyebrow reads "${eyebrow}"`);
    return `"${before}" -> "${SECOND_SCENARIO.title}", hash ${hash}`;
  });

  await check('desktop: selecting a resource opens it in the detail panel', async () => {
    const target = '[role=listbox] [role=option]:nth-child(2)';
    const name = await page.eval(
      `document.querySelector(${JSON.stringify(target)} + ' .resource__name').textContent`,
    );
    await page.click(target);
    await page.waitFor(
      `document.querySelector('.detail-panel #detail-heading')?.textContent.includes(${JSON.stringify(name)})`,
      `the detail panel heading to show ${name}`,
    );
    const selected = await page.eval(
      `document.querySelector(${JSON.stringify(target)}).getAttribute('aria-selected')`,
    );
    assert(selected === 'true', `option aria-selected is ${selected}`);
    const focused = await page.eval(`document.activeElement?.id`);
    assert(focused === 'detail-heading', `focus is on #${focused}, expected #detail-heading`);
    await page.waitFor(`location.hash.includes('item=')`, 'the URL hash to record the item');
    return `${name} shown, focus moved to the heading`;
  });

  const desktopShot = await page.screenshot('desktop.png', true);

  await check('desktop: axe-core scan (light theme)', () => page.axe());

  await check('desktop: axe-core scan (dark theme)', async () => {
    await page.setColorScheme('dark');
    try {
      // With no stored preference the theme follows the OS; the theme toggle reflects it.
      await page.waitFor(
        `document.querySelector('.app-header button[aria-pressed]')?.getAttribute('aria-pressed') === 'true'`,
        'the app to switch to the dark theme',
      );
      await page.screenshot('desktop-dark.png');
      return await page.axe();
    } finally {
      await page.setColorScheme('light');
    }
  });

  // Mobile ------------------------------------------------------------------------------
  await page.setViewport(MOBILE);

  await check('mobile: 390x844 layout loads without horizontal overflow', async () => {
    await page.goto(APP_URL);
    await page.waitFor(
      `document.querySelector('h1#scenario-title')?.textContent.trim()`,
      'the scenario h1',
    );
    await page.waitFor(
      `document.querySelectorAll('[role=listbox] [role=option]').length > 0`,
      'resource options',
    );
    const layout = await page.eval(`({
      inner: innerWidth,
      scroll: document.documentElement.scrollWidth,
      panel: Boolean(document.querySelector('.detail-panel')),
    })`);
    assert(layout.inner === MOBILE.width, `viewport is ${layout.inner}px wide`);
    assert(
      layout.scroll <= layout.inner,
      `page scrolls horizontally (${layout.scroll}px > ${layout.inner}px)`,
    );
    assert(!layout.panel, 'the side detail panel should not render on narrow screens');
    return `scrollWidth ${layout.scroll}px, no side panel`;
  });

  const mobileShot = await page.screenshot('mobile.png');

  await check('mobile: tapping a resource opens the detail drawer', async () => {
    const target = '[role=listbox] [role=option]:first-child';
    const name = await page.eval(
      `document.querySelector(${JSON.stringify(target)} + ' .resource__name').textContent`,
    );
    await page.click(target);
    await page.waitFor(
      `document.querySelector('dialog.modal--drawer')?.open &&
       document.querySelector('#drawer-heading')?.textContent.includes(${JSON.stringify(name)})`,
      `the drawer to open on ${name}`,
    );
    return `drawer open on ${name}`;
  });

  const drawerShot = await page.screenshot('mobile-drawer.png');

  await check('mobile: axe-core scan with the drawer open', () => page.axe());

  await check('mobile: closing the drawer returns focus to the list', async () => {
    await page.click('dialog.modal--drawer .modal__close');
    await page.waitFor(
      `!document.querySelector('dialog.modal--drawer').open`,
      'the drawer to close',
    );
    const role = await page.eval(`document.activeElement?.getAttribute('role')`);
    assert(role === 'option', `focus is on ${role ?? 'nothing'}, expected the resource option`);
    return 'drawer closed, focus back on the option';
  });

  // Whole session -----------------------------------------------------------------------
  record(
    'no console errors or page errors',
    problems.length === 0,
    problems.length === 0 ? '' : problems.map((p) => `\n      ${p}`).join(''),
  );

  console.log(
    `\nScreenshots: ${[desktopShot, mobileShot, drawerShot].join(', ')} (+ desktop-dark.png)`,
  );
}

// ---------------------------------------------------------------------------------------

async function main() {
  mkdirSync(OUT_DIR, { recursive: true });
  try {
    const response = await fetch(APP_URL);
    assert(response.ok, `HTTP ${response.status}`);
  } catch (error) {
    console.error(`FAIL  app reachable at ${APP_URL} - ${error.message}`);
    console.error('Start the preview first: npm run preview -- --port 4173 --strictPort');
    process.exit(1);
  }

  const profileDir = mkdtempSync(join(tmpdir(), 'drift-lens-chrome-'));
  const { chrome, endpoint } = launchChrome(profileDir);
  let cdp;
  try {
    cdp = await Cdp.connect(await endpoint);
    const { targetId } = await cdp.send('Target.createTarget', { url: 'about:blank' });
    const { sessionId } = await cdp.send('Target.attachToTarget', { targetId, flatten: true });
    await run(new Page(cdp, sessionId));
  } catch (error) {
    record('browser session', false, error instanceof Error ? error.message : String(error));
  } finally {
    cdp?.close();
    const exited = new Promise((r) => {
      if (chrome.exitCode !== null || chrome.signalCode !== null) r();
      else chrome.once('exit', r);
    });
    // Chrome runs in its own process group; signal the group so helpers exit too.
    try {
      process.kill(-chrome.pid, 'SIGTERM');
    } catch {
      chrome.kill();
    }
    await exited;
    try {
      // Helper processes can still be flushing the profile for a moment; retry.
      rmSync(profileDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
    } catch (error) {
      console.warn(`warning: could not remove ${profileDir}: ${error.message}`);
    }
  }

  const failed = results.filter((r) => !r.ok).length;
  console.log(
    `\n${failed === 0 ? 'PASS' : 'FAIL'}  ${results.length - failed}/${results.length} checks passed`,
  );
  process.exit(failed === 0 ? 0 : 1);
}

await main();
