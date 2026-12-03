import { expect, test, type Page } from '@playwright/test';

test.use({ serviceWorkers: 'block' });

const PUZZLE_0I01N = {
  v: 1,
  puzzles: [['0I01N', 'r1r3k1/3p1p1p/pq2p1p1/4P1N1/4Q2P/8/PPn2PP1/1K1R3R w - - 0 21', 'd1c1 b6b2 b1b2 a8b8 e4b4 b8b4', 2048, 'mateIn3']],
};

// Future FEN after 21.Rc1 (Level 1):
const LEVEL1_FUTURE_FEN = 'r1r3k1/3p1p1p/pq2p1p1/4P1N1/4Q2P/8/PPn2PP1/1KR4R b - - 1 21';

function pieceOnFen(fen: string, sq: string): string {
  const rows = fen.split(' ')[0]!.split('/');
  const targetFile = sq.charCodeAt(0) - 97;
  const targetRank = 8 - Number(sq[1]);
  const row = rows[targetRank]!;
  let file = 0;
  for (const ch of row) {
    if (ch >= '1' && ch <= '8') {
      file += Number(ch);
    } else {
      if (file === targetFile) {
        const color = ch === ch.toUpperCase() ? 'w' : 'b';
        return `${color}${ch.toUpperCase()}`;
      }
      file++;
    }
  }
  return 'empty';
}

async function waitForPaint(page: Page): Promise<void> {
  await page.evaluate(
    () => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))),
  );
}

async function mockPuzzleAndStart(page: Page): Promise<void> {
  await page.route('**/puzzles/ghost.json', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(PUZZLE_0I01N),
    });
  });
  await page.goto('/#/ghost');
  await expect(page.getByTestId('ghost-page')).toHaveAttribute('data-phase', 'study');
  await page.getByTestId('ghost-start').click();
  await expect(page.getByTestId('ghost-page')).toHaveAttribute('data-phase', 'narrate');
  await page.getByTestId('ghost-show-all').click();
  await expect(page.getByTestId('ghost-page')).toHaveAttribute('data-phase', 'check');
}

async function answerCheckCorrectly(page: Page): Promise<void> {
  await waitForPaint(page);
  const sq = (await page.getByTestId('ghost-check-square').innerText()).trim();
  const expected = pieceOnFen(LEVEL1_FUTURE_FEN, sq);
  await page.getByTestId(`check-btn-${expected}`).click();
  await expect(page.getByTestId('ghost-page')).toHaveAttribute('data-phase', 'move');
}

async function clickCgSquare(page: Page, sq: string): Promise<void> {
  const boardWrap = page.getByTestId('ghost-board');
  const orientation = (await boardWrap.getAttribute('data-orientation')) ?? 'white';
  const cgBoard = boardWrap.locator('cg-board');
  const box = await cgBoard.boundingBox();
  if (!box) throw new Error('Missing cg-board boundingBox');
  const file = sq.charCodeAt(0) - 97;
  const rank = sq.charCodeAt(1) - 49;
  const col = orientation === 'white' ? file : 7 - file;
  const row = orientation === 'white' ? 7 - rank : rank;
  await cgBoard.click({
    position: {
      x: ((col + 0.5) / 8) * box.width,
      y: ((row + 0.5) / 8) * box.height,
    },
  });
}

test('Level 1 typed move shows ✓ ✓ in feedback', async ({ page }) => {
  await mockPuzzleAndStart(page);
  await answerCheckCorrectly(page);
  await waitForPaint(page);

  await page.getByTestId('ghost-move-input').fill('Qxb2+');
  await page.getByTestId('ghost-move-input').press('Enter');

  await expect(page.getByTestId('ghost-page')).toHaveAttribute('data-phase', 'feedback');
  await expect(page.getByTestId('ghost-feedback-check')).toContainText('✓');
  await expect(page.getByTestId('ghost-feedback-move')).toContainText('✓');
});

test('Unparsed move stays in move phase; wrong move shows ✗ and solution', async ({ page }) => {
  await mockPuzzleAndStart(page);
  await answerCheckCorrectly(page);
  await waitForPaint(page);

  await page.getByTestId('ghost-move-input').fill('Qxe8');
  await page.getByTestId('ghost-move-input').press('Enter');
  await expect(page.getByTestId('ghost-page')).toHaveAttribute('data-phase', 'move');
  await expect(page.getByTestId('ghost-move-error')).toContainText('Not a legal move in the future position');

  await page.getByTestId('ghost-move-input').fill('Rc7');
  await page.getByTestId('ghost-move-input').press('Enter');
  await expect(page.getByTestId('ghost-page')).toHaveAttribute('data-phase', 'feedback');
  await expect(page.getByTestId('ghost-feedback-move')).toContainText('✗');
  await expect(page.getByTestId('ghost-solution')).toContainText('Qxb2+');
});

test('Two-square click entry works on the frozen board', async ({ page }) => {
  await mockPuzzleAndStart(page);
  await answerCheckCorrectly(page);
  await waitForPaint(page);

  await clickCgSquare(page, 'b6');
  await clickCgSquare(page, 'b2');

  await expect(page.getByTestId('ghost-page')).toHaveAttribute('data-phase', 'feedback');
  await expect(page.getByTestId('ghost-feedback-move')).toContainText('✓');
});

test('No horizontal overflow across Ghost-Ply phases', async ({ page }) => {
  await page.route('**/puzzles/ghost.json', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(PUZZLE_0I01N),
    });
  });

  const checkNoOverflow = async (label: string) => {
    await waitForPaint(page);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);
    expect(overflow, `Horizontal overflow during ${label}`).toBe(false);
  };

  await page.goto('/#/ghost');
  await expect(page.getByTestId('ghost-page')).toHaveAttribute('data-phase', 'study');
  await checkNoOverflow('study');

  await page.getByTestId('ghost-start').click();
  await page.getByTestId('ghost-show-all').click();
  await expect(page.getByTestId('ghost-page')).toHaveAttribute('data-phase', 'check');
  await checkNoOverflow('check');

  await answerCheckCorrectly(page);
  await checkNoOverflow('move');

  await page.getByTestId('ghost-move-input').fill('Qxb2+');
  await page.getByTestId('ghost-move-input').press('Enter');
  await expect(page.getByTestId('ghost-page')).toHaveAttribute('data-phase', 'feedback');
  await checkNoOverflow('feedback');
});
