import { expect, test } from '@playwright/test';

test.describe('Tool - JWT generator and verifier', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/jwt-generator-and-verifier');
  });

  test('Has correct title', async ({ page }) => {
    await expect(page).toHaveTitle('JWT generator and verifier - Tech Tools');
  });

  test('Signs an HS256 JWT and verifies it cleanly', async ({ page }) => {
    await expect(page.getByTestId('verify-signed-btn')).toBeVisible();
    await page.getByTestId('verify-signed-btn').click();
    await expect(page.getByTestId('jwt-sig-status')).toContainText('Signature: Valid');
  });
});
