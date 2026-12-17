const { test, expect } = require('@playwright/test');

const years = [2024, 2019, 1983, 1974, 1968, 1956];

test.beforeEach(async ({ page }, testInfo) => {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => {
    if (message.type() === 'error') errors.push(message.text());
  });
  page.on('requestfailed', request => {
    if (request.url().startsWith('http://127.0.0.1:4173/')) {
      errors.push(`${request.url()}: ${request.failure().errorText}`);
    }
  });
  page.on('response', response => {
    if (response.url().startsWith('http://127.0.0.1:4173/') && response.status() >= 400) {
      errors.push(`${response.status()} ${response.url()}`);
    }
  });
  testInfo.appErrors = errors;
});

test.afterEach(async ({}, testInfo) => {
  expect(testInfo.appErrors, 'Application and local asset errors').toEqual([]);
});

async function loadYear(page, year) {
  const responsePromise = page.waitForResponse(
    response => response.url().endsWith(`/seasons/bracket-${year}.json`)
  );
  await page.goto(`/#${year}`);
  const response = await responsePromise;
  expect(response.ok()).toBeTruthy();
  await expect(page.locator('#year-picker')).toHaveValue(String(year));
  await expect(page.locator('.canvas-wrap')).not.toHaveClass(/loading|error|message/);
}

async function expectBracket(page, year) {
  const style = await page.addStyleTag({ content: '.links { visibility: hidden !important; }' });
  try {
    await expect(page.locator('#canvas')).toHaveScreenshot(`${year}.png`, { animations: 'disabled' });
  } finally {
    await style.evaluate(element => element.remove());
  }
}

async function openChampionship(page) {
  // At the fixed 900px canvas size this point is inside the championship half-circle.
  await page.locator('#canvas').click({ position: { x: 500, y: 474 } });
  await expect(page.locator('#info')).toBeVisible();
}

for (const year of years) {
  test(`renders the completed ${year} bracket`, async ({ page }) => {
    await loadYear(page, year);
    await expectBracket(page, year);
  });
}

test('shows championship details for a seeded season', async ({ page }) => {
  await loadYear(page, 2024);
  await openChampionship(page);
  const info = page.locator('#info');
  await expect(info.locator('.team .title h1')).toHaveText(['Connecticut (1)', 'Purdue (1)']);
  await expect(info.locator('.score')).toHaveText(['75', '60']);
  await expect(info.locator('.score.winner')).toHaveText('75');
  await expect(info.locator('.meta')).toContainText('April 8, 2024');
  await expect(info.getByRole('link', { name: 'View Game Summary' })).toHaveAttribute(
    'href', 'https://www.sports-reference.com/cbb/boxscores/2024-04-08-21-purdue.html'
  );
});

test('shows championship details for a pre-seeding season', async ({ page }) => {
  await loadYear(page, 1956);
  await openChampionship(page);
  const info = page.locator('#info');
  await expect(info.locator('.team .title h1')).toHaveText(['San Francisco', 'Iowa']);
  await expect(info.locator('.score')).toHaveText(['83', '71']);
  await expect(info.locator('.score.winner')).toHaveText('83');
  await expect(info.locator('.meta')).toContainText('Evanston, IL');
  await expect(info.locator('.meta')).toContainText('March 23, 1956');
});

test('switches years and clears stale game details', async ({ page }) => {
  await loadYear(page, 2024);
  await openChampionship(page);

  const responsePromise = page.waitForResponse(
    response => response.url().endsWith('/seasons/bracket-2019.json')
  );
  await page.getByLabel('Choose Tournament Year').selectOption('2019');
  expect((await responsePromise).ok()).toBeTruthy();
  await expect(page).toHaveURL(/#2019$/);
  await expect(page.locator('#year-picker')).toHaveValue('2019');
  await expect(page.locator('.canvas-wrap')).not.toHaveClass(/loading|error|message/);
  await expect(page.locator('#info')).toHaveCount(0);
  await expectBracket(page, 2019);
  await openChampionship(page);
  await expect(page.locator('#info .team .title h1')).toHaveText(['Virginia (1)', 'Texas Tech (3)']);
  await expect(page.locator('#info .score')).toHaveText(['85', '77']);
});
