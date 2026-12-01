import { test, expect } from '@playwright/test';

test('Hong Kong tutorial walks through a scripted hand and offers solo play', async ({ page }, testInfo) => {
  test.setTimeout(180_000);
  await page.goto('/');
  await page.getByRole('button', { name: 'Hong Kong', exact: true }).click();
  await page.getByRole('button', { name: 'Tutorial', exact: true }).click();
  const card = page.locator('.tutorial-card');
  const next = card.getByRole('button', { name: 'Next', exact: true });
  // Clicks Next through explanation steps; action steps have no Next, so wait for the bots instead.
  const advanceUntil = async (text: string) => {
    await expect(async () => {
      if (!(await card.textContent())?.includes(text) && (await next.count())) await next.click();
      await expect(card).toContainText(text, { timeout: 100 });
    }).toPass({ timeout: 60_000 });
  };
  await advanceUntil('label every tile');
  await expect(next).toHaveCount(0);
  await page.getByRole('button', { name: 'Show tile labels' }).click();
  await expect(page.getByRole('button', { name: 'Hide tile labels' })).toBeVisible();
  await advanceUntil('North wind');
  const touch = testInfo.project.use.hasTouch === true;
  const press = (target: ReturnType<typeof page.locator>) => (touch ? target.tap() : target.click());
  const discard = (tile: number) => press(page.locator(`:is(.hand-row, .ml-hand-row) [data-tile-id="${tile}"]`).first());
  const claim = () => press(page.locator(':is(.claim-option, .ml-claim-option)').first());
  await expect(card).toContainText('North wind');
  await expect(page.locator(':is(.claim-option, .ml-claim-option)')).toHaveCount(0);
  await discard(30);
  await advanceUntil('Peng it');
  await expect(page.getByRole('button', { name: /^pass$/i })).toHaveCount(0);
  await claim();
  await advanceUntil('Discard the 1 of characters');
  await discard(0);
  await advanceUntil('Chi the 2 of bamboo');
  await claim();
  await advanceUntil('5 of dots');
  await discard(22);
  await advanceUntil('Any discard that completes your hand wins');
  await claim();
  await advanceUntil('at least 3');
  await advanceUntil("That's the basics");
  await expect(page.getByRole('button', { name: 'Back to menu', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Play solo', exact: true }).click();
  await expect(card).toHaveCount(0);
  await expect(page.locator(':is(.hand-row, .ml-hand-row)')).toBeVisible();
});

test('the tutorial starts with the fan overview closed after a game left it open', async ({ page }, testInfo) => {
  test.skip(testInfo.project.use.hasTouch === true, 'The corner fan overview is desktop only.');
  await page.goto('/');
  await page.getByRole('button', { name: 'Hong Kong', exact: true }).click();
  await page.getByRole('button', { name: 'Play solo', exact: true }).click();
  await page.getByRole('button', { name: 'Start game', exact: true }).click();
  await page.getByRole('button', { name: 'Expand fan values' }).click();
  await expect(page.locator('.rules-box')).toBeVisible();
  await page.getByRole('button', { name: 'Leave game', exact: true }).click();
  const confirm = page.getByRole('button', { name: /^leave$/i });
  if (await confirm.count()) await confirm.click();
  await page.getByRole('button', { name: 'Tutorial', exact: true }).click();
  await expect(page.locator('.tutorial-card')).toBeVisible();
  await expect(page.locator('.rules-box')).toHaveCount(0);
});

test('Wenzhou tutorial asks for the Hong Kong basics first, then plays a scripted hand', async ({ page }, testInfo) => {
  test.setTimeout(180_000);
  await page.goto('/');
  await page.getByRole('button', { name: 'Wenzhou', exact: true }).click();
  await page.getByRole('button', { name: 'Tutorial', exact: true }).click();
  await expect(page.getByText('assumes you know the basics')).toBeVisible();
  await page.getByRole('button', { name: 'Hong Kong first', exact: true }).click();
  await expect(page.getByText('assumes you know the basics')).toHaveCount(0);
  await page.getByRole('button', { name: 'Wenzhou', exact: true }).click();
  await page.getByRole('button', { name: 'Tutorial', exact: true }).click();
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  const card = page.locator('.tutorial-card');
  const next = card.getByRole('button', { name: 'Next', exact: true });
  const advanceUntil = async (text: string) => {
    await expect(async () => {
      if (!(await card.textContent())?.includes(text) && (await next.count())) await next.click();
      await expect(card).toContainText(text, { timeout: 100 });
    }).toPass({ timeout: 60_000 });
  };
  const touch = testInfo.project.use.hasTouch === true;
  const press = (target: ReturnType<typeof page.locator>) => (touch ? target.tap() : target.click());
  const discard = (tile: number) => press(page.locator(`:is(.hand-row, .ml-hand-row) [data-tile-id="${tile}"]`).first());
  await advanceUntil('last tile of the wall');
  await advanceUntil('called Caishen');
  await advanceUntil('Discard the North wind');
  await discard(30);
  await advanceUntil('Peng it with your two');
  // The joker gang is offered first; the plain peng is the scripted claim.
  await press(page.locator(':is(.claim-option, .ml-claim-option)').last());
  await advanceUntil('Discard the Green Dragon');
  await discard(32);
  await advanceUntil('Any discard that completes your hand wins');
  await press(page.locator(':is(.claim-option, .ml-claim-option)').first());
  await advanceUntil("That's the basics");
  await expect(page.getByRole('button', { name: 'Back to menu', exact: true })).toBeVisible();
});

test('MCR tutorial replaces a flower, falls short of 8 points once, then wins', async ({ page }, testInfo) => {
  test.setTimeout(180_000);
  await page.goto('/');
  await page.getByRole('button', { name: 'MCR', exact: true }).click();
  await page.getByRole('button', { name: 'Tutorial', exact: true }).click();
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  const card = page.locator('.tutorial-card');
  const next = card.getByRole('button', { name: 'Next', exact: true });
  const advanceUntil = async (text: string) => {
    await expect(async () => {
      if (!(await card.textContent())?.includes(text) && (await next.count())) await next.click();
      await expect(card).toContainText(text, { timeout: 100 });
    }).toPass({ timeout: 60_000 });
  };
  const touch = testInfo.project.use.hasTouch === true;
  const press = (target: ReturnType<typeof page.locator>) => (touch ? target.tap() : target.click());
  const discard = (tile: number) => press(page.locator(`:is(.hand-row, .ml-hand-row) [data-tile-id="${tile}"]`).first());
  await advanceUntil('Replace it');
  await press(page.getByRole('button', { name: /^replace$/i }));
  await advanceUntil('Discard the North wind');
  await discard(30);
  await advanceUntil('Peng it');
  await press(page.locator(':is(.claim-option, .ml-claim-option)').first());
  await advanceUntil('Discard the Green Dragon');
  await discard(32);
  await advanceUntil('worth only 7 points');
  await expect(page.locator('.mcr-qualification')).toContainText('7/8');
  await discard(7);
  await advanceUntil('Claim it');
  await press(page.locator(':is(.claim-option, .ml-claim-option)').first());
  await advanceUntil('make 8');
  await advanceUntil("That's the basics");
  await expect(page.getByRole('button', { name: 'Back to menu', exact: true })).toBeVisible();
});

test('classical tutorial explains points and multipliers, wins, and shows every hand settling', async ({ page }, testInfo) => {
  test.setTimeout(180_000);
  await page.goto('/');
  await page.getByRole('button', { name: 'Classical', exact: true }).click();
  await page.getByRole('button', { name: 'Tutorial', exact: true }).click();
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  const card = page.locator('.tutorial-card');
  const next = card.getByRole('button', { name: 'Next', exact: true });
  const advanceUntil = async (text: string) => {
    await expect(async () => {
      if (!(await card.textContent())?.includes(text) && (await next.count())) await next.click();
      await expect(card).toContainText(text, { timeout: 100 });
    }).toPass({ timeout: 60_000 });
  };
  const touch = testInfo.project.use.hasTouch === true;
  const press = (target: ReturnType<typeof page.locator>) => (touch ? target.tap() : target.click());
  const discard = (tile: number) => press(page.locator(`:is(.hand-row, .ml-hand-row) [data-tile-id="${tile}"]`).first());
  await advanceUntil('Discard the North wind');
  await discard(30);
  await advanceUntil('Peng it');
  await press(page.locator(':is(.claim-option, .ml-claim-option)').first());
  await advanceUntil('Discard the 8 of characters');
  await discard(7);
  await advanceUntil('A 5 of characters! Claim it');
  await press(page.locator(':is(.claim-option, .ml-claim-option)').first());
  await advanceUntil('doubles them to 80');
  await expect(page.locator('.win-card--won .win-fan')).toHaveText('80 points');
  await advanceUntil('collect 160');
  await advanceUntil("That's the basics");
  await expect(page.getByRole('button', { name: 'Back to menu', exact: true })).toBeVisible();
});
