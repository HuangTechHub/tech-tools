import { expect, test } from '@playwright/test';

test.describe('Tool - Timezone & meeting time converter', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/timezone-converter');
  });

  test('Has correct title', async ({ page }) => {
    await expect(page).toHaveTitle('Timezone & meeting time converter - Tech Tools');
  });

  test('Displays world timezone comparison table and UTC offsets', async ({ page }) => {
    await expect(page.getByText('Meeting Time Comparison')).toBeVisible();
    await expect(page.getByText('UTC+00:00').first()).toBeVisible();
    await expect(page.getByText('Asia/Tokyo')).toBeVisible();
  });
});
