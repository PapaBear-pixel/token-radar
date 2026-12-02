// Takes the three token-radar screenshots at 1440x900 (viewport-sized: the gate
// refuses a long side over 1440, so no full-page shots).
import { chromium } from 'playwright-core';

const CHROME = '/home/hatch/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome';
const PAGE = 'file:///home/hatch/workspace/makefun/token-radar-01/out/dashboard/index.html';
const OUT = '/home/hatch/workspace/makefun/token-radar-01/screenshots';

const browser = await chromium.launch({ executablePath: CHROME, args: ['--no-sandbox'] });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
page.on('pageerror', (e) => console.error('PAGE ERROR:', String(e)));
page.on('console', (m) => { if (m.type() === 'error') console.error('CONSOLE ERROR:', m.text()); });
await page.goto(PAGE, { waitUntil: 'load' });
await page.waitForSelector('table tbody tr', { timeout: 10000 });
await page.waitForTimeout(400);

// 1. The board.
await page.screenshot({ path: `${OUT}/1-board.png` });

// 2. A protocol's detail view: open the top row and scroll the detail into view.
await page.click('table tbody tr:first-child');
await page.waitForSelector('.detail', { timeout: 5000 });
await page.evaluate(() => document.querySelector('.detail').scrollIntoView({ block: 'start' }));
await page.waitForTimeout(300);
await page.screenshot({ path: `${OUT}/2-detail.png` });

// 3. A filtered view: back to the top, filter to one category.
await page.evaluate(() => window.scrollTo(0, 0));
await page.selectOption('select[aria-label="Filter by category"]', 'RWA');
await page.waitForTimeout(400);
await page.screenshot({ path: `${OUT}/3-filtered.png` });

await browser.close();
console.log('screenshots done');
