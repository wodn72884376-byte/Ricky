import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, expect, it } from 'vitest';

import { findProductDir } from '../details/intake.ts';

let root = '';
beforeAll(async () => {
  root = await mkdtemp(join(tmpdir(), 'intake-'));
  for (const d of ['Polo Bear Cotton Sweater', 'Polo Bear Cotton Sweater [100108713]', 'Garson Vest Black Disc']) {
    await mkdir(join(root, d));
  }
});
afterAll(() => rm(root, { recursive: true, force: true }));

it('정가가 달라 따로 등록한 상품은 코드가 붙은 폴더로 간다 (실측 2026-12-23 폴로 베어 Antique Cream)', async () => {
  expect(await findProductDir(root, 'Polo Bear Cotton Sweater', '100108713')).toBe('Polo Bear Cotton Sweater [100108713]');
});
it('원래 상품의 코드면 원래 폴더다', async () => {
  expect(await findProductDir(root, 'Polo Bear Cotton Sweater', '399277')).toBe('Polo Bear Cotton Sweater');
});
it('코드 폴더가 없는 상품은 예전처럼 이름으로 찾는다', async () => {
  expect(await findProductDir(root, 'Garson Vest', '1741M')).toBe('Garson Vest Black Disc');
  expect(await findProductDir(root, 'Garson Vest')).toBe('Garson Vest Black Disc');
  expect(await findProductDir(root, 'Nope', '1')).toBeNull();
});
