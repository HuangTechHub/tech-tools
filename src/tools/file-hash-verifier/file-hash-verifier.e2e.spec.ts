import { Buffer } from 'node:buffer';
import { expect, test } from '@playwright/test';

test.describe('Tool - File hash verifier', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/file-hash-verifier');
  });

  test('Has correct title', async ({ page }) => {
    await expect(page).toHaveTitle('File hash verifier - Tech Tools');
  });

  test('Computes and verifies hashes for an uploaded file', async ({ page }) => {
    await page.locator('input[type="file"]').setInputFiles({
      name: 'hello.txt',
      mimeType: 'text/plain',
      buffer: Buffer.from('hello world'),
    });

    await expect(page.getByText('Computed Hashes')).toBeVisible();
    await page.getByPlaceholder('Paste expected MD5, SHA-1, SHA-256, or SHA-512 checksum...').fill('b94d27b9934d3e08a52e52d7da7dabfac484efe37a5380ee9088f7ace2efcde9');
    await expect(page.getByTestId('checksum-match')).toBeVisible();
  });
});
