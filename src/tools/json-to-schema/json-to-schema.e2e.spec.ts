import { expect, test } from '@playwright/test';

test.describe('Tool - JSON to TypeScript / Zod / JSON Schema', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/json-to-schema');
  });

  test('Has correct title', async ({ page }) => {
    await expect(page).toHaveTitle('JSON to TypeScript / Zod / JSON Schema - Tech Tools');
  });

  test('Generates TypeScript and switches to Zod schema', async ({ page }) => {
    await expect(page.getByTestId('area-content')).toContainText('export interface TechToolConfig');
    await page.getByText('Zod Schema').click();
    await expect(page.getByTestId('area-content')).toContainText('z.object(');
  });
});
