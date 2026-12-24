import { expect, test } from '@playwright/test';

test.describe('Tool - .env converter', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/env-converter');
  });

  test('Has correct title', async ({ page }) => {
    await expect(page).toHaveTitle('.env converter - Tech Tools');
  });

  test('Converts sample .env to Docker Compose map and supports secret masking', async ({ page }) => {
    await expect(page.getByTestId('area-content')).toContainText('environment:');
    await expect(page.getByTestId('area-content')).toContainText('APP_ENV: production');
    await page.getByTestId('mask-secrets-checkbox').click();
    await expect(page.getByTestId('area-content')).toContainText('API_TOKEN: "********"');
  });
});
