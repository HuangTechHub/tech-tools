import { expect, test } from '@playwright/test';

test.describe('Tool - cURL converter', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/curl-converter');
  });

  test('Has correct title', async ({ page }) => {
    await expect(page).toHaveTitle('cURL converter - Tech Tools');
  });

  test('Converts sample cURL to fetch and PowerShell', async ({ page }) => {
    await expect(page.getByTestId('area-content')).toContainText('await fetch(');
    await page.getByRole('button', { name: 'PowerShell' }).click();
    await expect(page.getByTestId('area-content')).toContainText('Invoke-RestMethod');
  });
});
