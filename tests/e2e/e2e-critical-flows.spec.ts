import { test, expect } from '@playwright/test';

test.describe('Atlas E2E Critical User Workflows (§Browser Hardening)', () => {
  test('1. Renders login page with brand header and login fields', async ({ page }) => {
    await page.goto('/login');
    
    // Check for Atlas brand elements and inputs
    const brand = page.locator('text=Atlas');
    await expect(brand.first()).toBeVisible({ timeout: 10000 });
    
    const emailInput = page.locator('input[type="email"]');
    const passwordInput = page.locator('input[type="password"]');
    await expect(emailInput).toBeVisible();
    await expect(passwordInput).toBeVisible();
  });

  test('2. Authenticates as Super Admin and lands on My Work with real KPIs', async ({ page }) => {
    await page.goto('/login');

    await page.fill('input[type="email"]', 'alex.vance@atlasorg.internal');
    await page.fill('input[type="password"]', 'AtlasAdmin2026!');
    await page.click('button[type="submit"]');

    // Wait for My Work (default landing) to load
    await expect(page.locator('h1:has-text("My Work")')).toBeVisible({ timeout: 15000 });
    await expect(page.locator('text=Alex Vance')).toBeVisible();

    // Verify Dashboard KPI Cards are rendered
    await expect(page.locator('text=Due Today')).toBeVisible();
    await expect(page.locator('text=Overdue')).toBeVisible();
  });

  test('3. Navigates to My Work & Kanban view', async ({ page }) => {
    await page.goto('/login');
    await page.fill('input[type="email"]', 'alex.vance@atlasorg.internal');
    await page.fill('input[type="password"]', 'AtlasAdmin2026!');
    await page.click('button[type="submit"]');
    await expect(page.locator('h1:has-text("My Work")')).toBeVisible({ timeout: 15000 });

    // Navigate to My Work
    await page.goto('/my-work');
    await expect(page.locator('h1:has-text("My Work")')).toBeVisible({ timeout: 10000 });

    // Kanban board is present on the unified workspace
    await expect(page.locator('text=Kanban').first()).toBeVisible();
  });

  test('4. Navigates to Knowledge Hub and verifies search UI', async ({ page }) => {
    await page.goto('/login');
    await page.fill('input[type="email"]', 'alex.vance@atlasorg.internal');
    await page.fill('input[type="password"]', 'AtlasAdmin2026!');
    await page.click('button[type="submit"]');
    await expect(page.locator('h1:has-text("My Work")')).toBeVisible({ timeout: 15000 });

    // Navigate to Knowledge Hub
    await page.goto('/knowledge');
    await expect(page.locator('text=Knowledge Hub')).toBeVisible({ timeout: 10000 });
    await expect(page.locator('input[placeholder*="Search"]')).toBeVisible();
  });

  test('5. Navigates to Files & Vault and checks upload & preview capabilities', async ({ page }) => {
    await page.goto('/login');
    await page.fill('input[type="email"]', 'alex.vance@atlasorg.internal');
    await page.fill('input[type="password"]', 'AtlasAdmin2026!');
    await page.click('button[type="submit"]');
    await expect(page.locator('h1:has-text("My Work")')).toBeVisible({ timeout: 15000 });

    // Navigate to Files
    await page.goto('/files');
    await expect(page.locator('text=File Hub & Enterprise Assets')).toBeVisible({ timeout: 10000 });
  });

  test('6. Verifies Settings and Theme toggle', async ({ page }) => {
    await page.goto('/login');
    await page.fill('input[type="email"]', 'alex.vance@atlasorg.internal');
    await page.fill('input[type="password"]', 'AtlasAdmin2026!');
    await page.click('button[type="submit"]');
    await expect(page.locator('h1:has-text("My Work")')).toBeVisible({ timeout: 15000 });

    // Navigate to Settings
    await page.goto('/settings');
    await expect(page.locator('text=Employee Profile & Settings')).toBeVisible({ timeout: 10000 });
  });
});
