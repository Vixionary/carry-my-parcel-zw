import { test, expect } from '@playwright/test';

test.describe('Carry My Parcel ZW — Web & Business E2E Journeys', () => {
  test('Public Home: interactive Harare–Bulawayo route price estimator and corridor map render cleanly', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByText('Your Journey.')).toBeVisible();
    await expect(page.getByText('Zimbabwe Interactive Corridor Map')).toBeVisible();

    await page.getByRole('button', { name: /Calculate Suggested Price/i }).click();
    await expect(page.getByText('Suggested Marketplace Price')).toBeVisible();
  });

  test('Sender Auth & Unified Workspace: sign in with dev sender and publish Harare -> Gweru parcel', async ({ page }) => {
    await page.goto('/auth');
    await page.getByPlaceholder('you@example.co.zw or +263772123456').fill('sender.dev@carrymyparcel.co.zw');
    await page.locator('input[type="password"]').fill('DevSender#2026!');
    await page.getByRole('button', { name: 'Sign In' }).click();

    await page.waitForURL('**/app');
    await expect(page.getByText('Create Parcel Delivery Request')).toBeVisible();

    await page.getByPlaceholder('e.g. Solar Inverter & Cables').fill('Playwright Test Box');
    await page.locator('textarea').fill('Sealed business documents and cables');
    await page.locator('input').nth(3).fill('Kudzai Ncube');
    await page.getByPlaceholder('+263774222333').fill('+263774222333');
    await page.locator('input[type="checkbox"]').check();
    await page.getByRole('button', { name: /Publish Parcel & Find Verified Travellers/i }).click();

    await expect(page.getByText(/Instant Compatible Travellers/i)).toBeVisible();
  });

  test('Business Portal: loads multi-employee RBAC and bulk CSV dispatch UI', async ({ page }) => {
    await page.goto('/business');
    await expect(page.getByText('Carry My Parcel ZW Business Portal')).toBeVisible();
    await expect(page.getByText('Bulk CSV Parcel Dispatch')).toBeVisible();
  });
});

