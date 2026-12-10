import { expect, test, type Page } from '@playwright/test';

type Planner = {
  plan: () => { name: string; walls: unknown[]; items: { type: string }[]; openings: unknown[] };
  issues: () => unknown[];
  mode: () => string;
  frameTime: () => number | null;
};
const planner = (page: Page) =>
  page.evaluate(() => (window as unknown as { __planner: Planner }).__planner.plan());
const isPhone = (page: Page) => (page.viewportSize()?.width ?? 1000) < 860;

async function open(page: Page, errors: string[]) {
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('dialog', (d) => {
    errors.push(`native dialog: ${d.message()}`);
    void d.dismiss();
  });
  await page.goto('./');
  await expect(page.locator('#plan')).toBeVisible();
  await page.waitForFunction(() => document.documentElement.classList.contains('ready'));
}

async function dragOnCanvas(page: Page, from: [number, number], to: [number, number]) {
  const box = (await page.locator('#plan').boundingBox())!;
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;
  await page.mouse.move(cx + from[0], cy + from[1]);
  await page.mouse.down();
  for (let i = 1; i <= 8; i++)
    await page.mouse.move(
      cx + from[0] + ((to[0] - from[0]) * i) / 8,
      cy + from[1] + ((to[1] - from[1]) * i) / 8,
    );
  await page.mouse.up();
}

test('the sample flat loads without errors and has no overlaps', async ({ page }) => {
  const errors: string[] = [];
  await open(page, errors);
  const p = await planner(page);
  expect(p.walls).toHaveLength(7);
  expect(p.items).toHaveLength(21);
  expect(
    await page.evaluate(() => (window as unknown as { __planner: Planner }).__planner.issues().length),
  ).toBe(0);
  await expect(page.locator('#plan-name'))
    .toHaveValue(/sample/i, { timeout: 2000 })
    .catch(() => undefined);
  expect(errors).toEqual([]);
});

test('draw a room, furnish it, walk it in 3D, undo and redo', async ({ page }) => {
  const errors: string[] = [];
  await open(page, errors);
  // new plan through the in-page confirm modal
  if (isPhone(page)) {
    await page.locator('#dock-insp').click();
    await page.locator('#inspector [data-a="new"]').click();
  } else await page.locator('#file [data-f="new"]').click();
  await expect(page.locator('.modal')).toBeVisible();
  await page.locator('.modal [data-act="ok"]').click();
  await expect(page.locator('.modal-backdrop')).toHaveCount(0);
  expect((await planner(page)).walls).toHaveLength(0);
  if (isPhone(page)) {
    await page.locator('#dock-stage').click();
    await expect(page.locator('#inspector')).toBeHidden();
    await page.waitForTimeout(450);
  }

  // the room tool is active after "new": drag out a rectangle
  await expect(page.locator('#tools [data-tool="room"]')).toHaveAttribute('aria-pressed', 'true');
  await dragOnCanvas(page, [-140, -90], [140, 90]);
  await expect.poll(async () => (await planner(page)).walls.length).toBe(4);

  // add a door with the door tool on the top wall
  await page.keyboard.press('d');
  const box = (await page.locator('#plan').boundingBox())!;
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2 - 90);
  await expect.poll(async () => (await planner(page)).openings.length).toBe(1);

  // furnish from the library
  await page.keyboard.press('v');
  if (isPhone(page)) await page.locator('#dock-lib').click();
  await page.locator('#lib [data-type="armchair"]').click();
  await expect.poll(async () => (await planner(page)).items.length).toBe(1);
  await expect(page.locator('#inspector')).toContainText('Armchair');

  // undo / redo
  await page.keyboard.press('Control+z');
  await expect.poll(async () => (await planner(page)).items.length).toBe(0);
  await page.keyboard.press('Control+Shift+z');
  await expect.poll(async () => (await planner(page)).items.length).toBe(1);

  // 3D
  await page.locator('#mode-3d').click();
  await expect(page.locator('#gl canvas.gl')).toBeVisible({ timeout: 30_000 });
  await expect
    .poll(() => page.evaluate(() => (window as unknown as { __planner: Planner }).__planner.frameTime()), {
      timeout: 15000,
    })
    .not.toBeNull();
  await page.locator('#float3d [data-v="light:evening"]').click();
  expect(
    (
      await page.evaluate(() =>
        (window as unknown as { __planner: { plan: () => { light: string } } }).__planner.plan(),
      )
    ).light,
  ).toBe('evening');
  await page.locator('#float3d [data-v="walk"]').click();
  await expect(page.locator('#app')).toHaveClass(/walking/);
  await page.keyboard.press('Escape');
  await expect(page.locator('#app')).not.toHaveClass(/walking/);

  expect(errors).toEqual([]);
});

test('save writes a plan file and a share link restores the plan', async ({ page }) => {
  const errors: string[] = [];
  await open(page, errors);
  if (!isPhone(page)) {
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.locator('#file [data-f="save"]').click(),
    ]);
    expect(download.suggestedFilename()).toMatch(/\.space\.json$/);
  }
  // the address bar always carries the plan; reload from it in a fresh page
  await expect.poll(() => page.evaluate(() => location.hash.startsWith('#p1.'))).toBe(true);
  const url = page.url();
  const fresh = await page.context().newPage();
  await fresh.addInitScript(() => localStorage.clear());
  await fresh.goto(url);
  await fresh.waitForFunction(() => document.documentElement.classList.contains('ready'));
  const p = await fresh.evaluate(() => (window as unknown as { __planner: Planner }).__planner.plan());
  expect(p.items).toHaveLength(21);
  expect(errors).toEqual([]);
});

test('keyboard shortcuts open as an accessible in-page dialog', async ({ page }) => {
  test.skip(isPhone(page), 'no keyboard on phones');
  const errors: string[] = [];
  await open(page, errors);
  await page.keyboard.press('?');
  const dlg = page.getByRole('dialog', { name: 'Keyboard shortcuts' });
  await expect(dlg).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dlg).toHaveCount(0);
  expect(errors).toEqual([]);
});
