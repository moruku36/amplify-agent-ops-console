// Opens the shared task board in headless Chrome, as a visitor with the link would,
// and saves it to private-data/board.json. Needs Google Chrome on this machine.
import { JSDOM } from 'jsdom';
import { chromium } from 'playwright-core';

import { parseBoardAgentIds, waitForBoard } from '../src/owner/boardReader.ts';
import { save, sourceUrl } from './private-data.mjs';

const expectedAgentIds = parseBoardAgentIds(process.env.BOARD_AGENT_IDS);
const url = sourceUrl('BOARD_URL', 'board.json');
const browser = await chromium.launch({ channel: 'chrome', headless: true });
let board;
try {
  let page;
  try {
    page = await browser.newPage();
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60_000 });
  } catch {
    // Browser errors can quote the private link.
    throw new Error('タスクボードを開けませんでした。');
  }
  const frame = page.frameLocator('iframe');
  board = await waitForBoard({
    expectedAgentIds,
    sourceUrl: url,
    readSnapshot: async (remainingMs) => {
      const html = await frame
        .locator('body')
        .evaluate((element) => element.innerHTML, undefined, { timeout: remainingMs });
      return JSDOM.fragment(html);
    },
  });
} finally {
  await browser.close();
}
save('board.json', board);
console.log(`ボード\t${board.observedAt}\t担当${board.agents.length}`);
