import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

test('API client respects VITE_API_BASE_URL and contains no hardcoded secrets', () => {
  const apiClientSource = readFileSync(
    new URL('../src/services/apiClient.ts', import.meta.url),
    'utf-8'
  );
  assert.match(apiClientSource, /VITE_API_BASE_URL/);
  assert.doesNotMatch(apiClientSource, /AKIA[0-9A-Z]{16}/);
  assert.doesNotMatch(apiClientSource, /supabase_service_role/i);
});

test('Environment types cover Development, Staging, and Production', () => {
  const typesSource = readFileSync(
    new URL('../src/types/platform.ts', import.meta.url),
    'utf-8'
  );
  assert.match(typesSource, /'Development'/);
  assert.match(typesSource, /'Staging'/);
  assert.match(typesSource, /'Production'/);
  assert.match(typesSource, /'Plan Review'/);
  assert.match(typesSource, /'Deployed'/);
});

test('Request form renders conditional resource tabs for EC2, S3, and RDS', () => {
  const reqPageSource = readFileSync(
    new URL('../src/pages/developer/RequestInfrastructurePage.tsx', import.meta.url),
    'utf-8'
  );
  assert.match(reqPageSource, /EC2 Instance/);
  assert.match(reqPageSource, /S3 Bucket/);
  assert.match(reqPageSource, /RDS Database/);
});
