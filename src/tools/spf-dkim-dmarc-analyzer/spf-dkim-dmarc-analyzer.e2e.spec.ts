import { expect, test } from '@playwright/test';

test.describe('Tool - SPF / DKIM / DMARC analyzer', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/spf-dkim-dmarc-analyzer');
  });

  test('Has correct title', async ({ page }) => {
    await expect(page).toHaveTitle('SPF / DKIM / DMARC analyzer - Tech Tools');
  });

  test('Can inspect a DMARC record offline', async ({ page }) => {
    await page.getByText('Inspect Record').click();
    await page.getByRole('button', { name: 'DMARC' }).click();
    await expect(page.getByText('DMARC Inspection')).toBeVisible();
    await expect(page.getByText('Policy: reject')).toBeVisible();
  });
});
