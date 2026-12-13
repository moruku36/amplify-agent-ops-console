// Opens the shared task board in headless Chrome, as a visitor with the link would,
// and saves it to private-data/board.json. Needs Google Chrome on this machine.
import { JSDOM } from 'jsdom';
import { chromium } from 'playwright-core';

import { readBoard } from '../src/owner/boardReader.ts';
import { parseBoard } from '../src/owner/data.ts';
import { save, sourceUrl } from './private-data.mjs';

const url = sourceUrl('BOARD_URL', 'board.json');
const browser = await chromium.launch({ channel: 'chrome', headless: true });
let html;
try {
  const page = await browser.newPage();
  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60_000 });
  const board = page.frameLocator('iframe');
  await board.locator('.agent-card').first().waitFor({ timeout: 60_000 });
  html = await board.locator('html').evaluate((element) => element.outerHTML);
} catch (error) {
  // Browser errors can quote the private link, so only the kind of error is shown.
  throw new Error(`タスクボードを開けませんでした（${error?.name ?? 'Error'}）。`);
} finally {
  await browser.close();
}
const board = parseBoard(readBoard(new JSDOM(html).window.document, url));
save('board.json', board);
console.log(`ボード\t${board.observedAt}\t担当${board.agents.length}`);
