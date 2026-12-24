import { expect, test } from '@playwright/test';

test.describe('Tool - Data storage & transfer calculator', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/data-transfer-calculator');
  });

  test('Has correct title', async ({ page }) => {
    await expect(page).toHaveTitle('Data storage & transfer calculator - Tech Tools');
  });

  test('Displays estimated transfer time and unit conversions', async ({ page }) => {
    await expect(page.getByTestId('transfer-eta')).toContainText('Estimated Transfer Time:');
    await expect(page.getByText('SI Decimal Units (Base 1000)')).toBeVisible();
    await expect(page.getByText('IEC Binary Units (Base 1024)')).toBeVisible();
  });
});
