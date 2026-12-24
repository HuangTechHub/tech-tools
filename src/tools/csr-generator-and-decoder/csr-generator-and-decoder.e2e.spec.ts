import { expect, test } from '@playwright/test';

test.describe('Tool - CSR generator and decoder', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/csr-generator-and-decoder');
  });

  test('Has correct title', async ({ page }) => {
    await expect(page).toHaveTitle('CSR generator and decoder - Tech Tools');
  });

  test('Can generate and inspect a CSR', async ({ page }) => {
    await page.getByTestId('generate-csr-btn').click();
    await expect(page.getByText('Certificate Signing Request (PEM)')).toBeVisible({ timeout: 15000 });
    await page.getByTestId('inspect-generated-csr-btn').click();
    await expect(page.getByText('Decoded CSR Details')).toBeVisible();
    await expect(page.getByText('Signature: Valid')).toBeVisible();
  });
});
