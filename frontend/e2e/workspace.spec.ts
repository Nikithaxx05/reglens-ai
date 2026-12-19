import { expect, test } from '@playwright/test';
import { resolve } from 'node:path';

test('upload synthetic frameworks, review matches, and inspect cited evidence', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('Email').fill('admin@example.test');
  await page.getByLabel('Password').fill('browser test fixture password');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('heading', { name: 'Overview' })).toBeVisible();

  for (const [file, framework] of [['northstar', 'Northstar'], ['harbor', 'Harbor'], ['ridge', 'Ridge']]) {
    await page.getByRole('navigation', { name: 'Workspace navigation' }).getByRole('link', { name: 'Upload document' }).click();
    await page.getByLabel('Framework name').fill(framework);
    await page.locator('input[type=file]').setInputFiles(resolve('../samples', file + '.txt'));
    await page.getByRole('button', { name: 'Upload and extract' }).click();
    await expect(page.getByRole('status')).toContainText('ready');
    await page.getByRole('link', { name: 'Open library' }).click();
  }
  await expect(page.getByRole('row')).toHaveCount(4);
  await page.getByRole('link', { name: 'Framework mappings' }).click();
  await page.getByRole('button', { name: 'Generate mappings' }).click();
  await expect(page.getByRole('status').filter({ hasText: '47 new comparisons generated.' })).toBeVisible();
  await page.getByRole('link', { name: 'Review queue' }).click();
  await page.getByRole('button', { name: 'Approve', exact: true }).first().click();
  await expect(page.getByRole('navigation', { name: 'Pagination' })).toContainText('of 46');
  await page.getByRole('link', { name: 'Overview' }).click();
  await expect(page.getByRole('link', { name: '12 Extracted criteria' })).toBeVisible();
  await expect(page.getByRole('link', { name: '1 Approved mappings' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Requirement counts per category' })).toBeVisible();
  if (process.env.REGLENS_SCREENSHOTS) await page.screenshot({ path: '../docs/dashboard.png', fullPage: true });

  await page.getByRole('link', { name: 'Knowledge assistant' }).click();
  await page.getByLabel('Question').fill('What backup media encryption is required?');
  await page.getByRole('button', { name: 'Find evidence' }).click();
  await page.getByRole('button', { name: 'northstar.txt · p. 1' }).click();
  await expect(page.getByRole('dialog')).toContainText('Organizations shall encrypt backup media at rest.');
  await page.getByRole('button', { name: 'Close', exact: true }).click();

  await page.getByRole('link', { name: 'Evaluation', exact: true }).click();
  await expect(page.getByRole('row', { name: /extraction f1/ })).toBeVisible();
  if (process.env.REGLENS_SCREENSHOTS) await page.screenshot({ path: '../docs/evaluation.png', fullPage: true });
  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page.getByRole('heading', { name: 'Sign in to your workspace' })).toBeVisible();
});

test('administrator creates a reviewer with read and review navigation on mobile', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await page.getByLabel('Email').fill('admin@example.test');
  await page.getByLabel('Password').fill('browser test fixture password');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await page.getByRole('link', { name: 'Manage accounts' }).click();
  await page.getByLabel('Email').fill('reviewer@example.test');
  await page.getByLabel('Temporary password').fill('reviewer browser fixture');
  await page.getByLabel('Role', { exact: true }).selectOption('reviewer');
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByRole('status')).toContainText('Created reviewer@example.test');
  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page.getByRole('heading', { name: 'Sign in to your workspace' })).toBeVisible();
  await page.getByLabel('Email').fill('reviewer@example.test');
  await page.getByLabel('Password', { exact: true }).fill('reviewer browser fixture');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('heading', { name: 'Overview' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Review queue' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Manage accounts' })).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Upload document' })).toHaveCount(0);
});
