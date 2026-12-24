import { expect, test } from '@playwright/test';

test.describe('Tool - CSV to JSON', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/csv-to-json');
  });

  test('Has correct title', async ({ page }) => {
    await expect(page).toHaveTitle('CSV to JSON - Tech Tools');
  });

  test('Converts sample CSV into JSON output and table preview', async ({ page }) => {
    await expect(page.getByTestId('area-content')).toContainText('"Ada Lovelace"');
    await expect(page.getByText('Table Preview (3 of 3 rows)')).toBeVisible();
  });
});
