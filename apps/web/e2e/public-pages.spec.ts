import { expect, test } from '@playwright/test';

test('registration validates password confirmation before sending data', async ({ page }) => {
  await page.goto('/en/register');
  await page.locator('#reg-phone').fill('+251911223344');
  await page.locator('#reg-name').fill('Test User');
  await page.locator('#reg-password').fill('ExamplePassword123!');
  await page.locator('#reg-confirm-password').fill('DifferentPassword123!');
  await page.getByRole('checkbox').nth(0).check();
  await page.getByRole('checkbox').nth(1).check();
  await page.locator('form button[type="submit"]').click();
  await expect(page.getByRole('status')).toBeVisible();
});

test('login and public directory are reachable on a narrow screen', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto('/en/login');
  await expect(page.locator('#login-identifier')).toBeVisible();
  await expect(page.locator('#login-password')).toBeVisible();
  await page.goto('/en/directory');
  await expect(page.locator('main h1')).toBeVisible();
  await expect(page).toHaveURL(/\/en\/directory$/);
  await expect(page).not.toHaveTitle(/500|Internal Server Error/);
});

for (const width of [768, 1440]) {
  test(`registration is usable at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/en/register');
    await expect(page.locator('#reg-phone')).toBeVisible();
    await expect(page.locator('#reg-confirm-password')).toBeVisible();
  });
}
