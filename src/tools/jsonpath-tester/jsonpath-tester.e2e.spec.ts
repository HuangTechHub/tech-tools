import { expect, test } from '@playwright/test';

test.describe('Tool - JSONPath tester', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/jsonpath-tester');
  });

  test('Has correct title', async ({ page }) => {
    await expect(page).toHaveTitle('JSONPath tester - Tech Tools');
  });

  test('Evaluates default JSONPath filter query', async ({ page }) => {
    await expect(page.getByTestId('area-content')).toContainText('Sayings of the Century');
    await expect(page.getByTestId('area-content')).toContainText('Moby Dick');
  });
});
