import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import test from 'node:test';
import { runPortable } from './release-launcher.mjs';

test('実配布物はPATHにNodeやpnpmがなくてもヘルプを表示し、設定エラーを正常に通知する', async () => {
  const { version } = JSON.parse(await readFile('package.json', 'utf8'));
  const platform = process.platform === 'win32' ? 'windows' : 'linux';
  const name = `udobs-${version}-${platform}-x64`;
  const temporary = await mkdtemp(join(tmpdir(), 'udobs portable smoke '));
  try {
    if (process.platform === 'win32') {
      execFileSync('7z', ['x', resolve('release', `${name}.zip`), `-o${temporary}`], { stdio: 'pipe' });
    } else {
      execFileSync('tar', ['-xzf', resolve('release', `${name}.tar.gz`), '-C', temporary]);
    }
    const packaged = join(temporary, name);
    const help = runPortable(packaged, ['--help'], temporary);
    assert.equal(help.error, undefined, String(help.error));
    assert.equal(help.status, 0, help.stderr);
    assert.match(help.stdout, /--udtalk-url/);
    assert.ok(help.stdout.includes(join(packaged, 'logs')), help.stdout);
    // 外部接続を始めず、配布物の.envを読むことと失敗時の終了コードを確認する。
    await writeFile(join(packaged, '.env'), 'OBS_INPUT_NAME=portable-caption\nUDTALK_PUBLIC_URL=invalid\n');
    const invalid = runPortable(packaged, [], temporary);
    assert.equal(invalid.error, undefined, String(invalid.error));
    assert.equal(invalid.status, 1, invalid.stderr);
    console.log('Portable smoke: bundled Node, dependency import, --help, error exit status, package-local logs OK');
  } finally {
    await rm(temporary, { recursive: true, force: true });
  }
});
