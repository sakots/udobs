import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { chmod, copyFile, mkdtemp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { runPortable } from './release-launcher.mjs';

const packager = fileURLToPath(new URL('../scripts/package-release.mjs', import.meta.url));

test('同梱配布物は3形式とも外部Nodeなしで依存を読み、設定位置・引数・終了コードを保つ', async () => {
  const root = await mkdtemp(join(tmpdir(), 'udobs-release-test-'));
  try {
    const platform = process.platform === 'win32' ? 'windows' : 'linux';
    const name = `udobs-1.2.3-${platform}-x64`;
    const files = {
      'package.json': JSON.stringify({ version: '1.2.3', type: 'module' }),
      '.env.example': 'OBS_PASSWORD=\n',
      'README.md': 'setup instructions',
      'CHANGELOG.md': 'changes',
      'LICENSE': 'application license',
      'docs/development.md': 'development',
      'openspec/specs/example/spec.md': 'specification',
      'openspec/config.yaml': 'schema: spec-driven',
      'node_modules/undici/package.json': JSON.stringify({ type: 'module', exports: './index.js' }),
      'node_modules/undici/index.js': 'export const caption = "dependency loaded";',
      'node_modules/undici/LICENSE': 'dependency license',
      'dist/src/index.js': `import { readFileSync } from 'node:fs';
        import { caption } from 'undici';
        console.log(JSON.stringify({ caption, setting: readFileSync('.env', 'utf8'), args: process.argv.slice(2) }));
        if (process.argv.includes('--fail')) process.exitCode = 17;`,
    };
    const excludedFiles = {
      '.env': 'PRIVATE_PASSWORD=secret',
      'logs/private.log': 'private conversation',
      '.git/config': 'private repository metadata',
      'node_modules/private/index.js': 'unrelated local dependency',
      'node_modules/typescript/index.js': 'development dependency',
      'src/index.ts': 'source',
      'dist/test/private.test.js': 'test output',
      'openspec/changes/private/proposal.md': 'unreleased work',
    };
    for (const [path, content] of Object.entries({ ...files, ...excludedFiles })) {
      const destination = join(root, path);
      await mkdir(join(destination, '..'), { recursive: true });
      await writeFile(destination, content);
    }
    await mkdir(join(root, 'scripts'));
    for (const file of ['start-portable.cmd', 'start-portable.sh']) {
      await copyFile(new URL(`../scripts/${file}`, import.meta.url), join(root, 'scripts', file));
    }
    const nodeRoot = join(root, 'node runtime');
    const executable = join(nodeRoot, process.platform === 'win32' ? 'node.exe' : 'bin/node');
    await mkdir(join(executable, '..'), { recursive: true });
    if (process.platform === 'win32') {
      await copyFile(process.execPath, executable);
    } else {
      // 小さな圧縮fixture。配布物の本物のNodeバイナリは別のsmokeで検証する。
      await writeFile(executable, `#!/bin/sh\n"${process.execPath}" "$@"\n`);
      await chmod(executable, 0o755);
    }
    await writeFile(join(nodeRoot, 'LICENSE'), 'runtime license');
    execFileSync(process.execPath, [packager, '--node-root', nodeRoot], { cwd: root, stdio: 'pipe' });
    assert.deepEqual((await readdir(join(root, 'release'))).sort(), [
      `${name}.7z`, `${name}.tar.gz`, `${name}.zip`,
    ]);
    for (const extension of ['zip', 'tar.gz', '7z']) {
      const extraction = join(root, `extract with spaces ${extension}`);
      await mkdir(extraction);
      const archive = join(root, 'release', `${name}.${extension}`);
      if (extension === 'tar.gz') {
        const tar = process.platform === 'win32' ? join(process.env.SystemRoot, 'System32', 'tar.exe') : 'tar';
        execFileSync(tar, ['-xzf', archive, '-C', extraction]);
      } else {
        execFileSync('7z', ['x', archive, `-o${extraction}`], { stdio: 'pipe' });
      }
      assert.deepEqual(await readdir(extraction), [name]);
      const packaged = join(extraction, name);
      const paths = (await readdir(packaged, { recursive: true })).map(path => path.split(sep).join('/'));
      for (const path of Object.keys(excludedFiles)) {
        assert.ok(!paths.includes(path), `${extension}: ${path} must not be distributed`);
      }
      assert.equal(await readFile(join(packaged, 'runtime/LICENSE'), 'utf8'), 'runtime license');
      assert.equal(await readFile(join(packaged, 'node_modules/undici/LICENSE'), 'utf8'), 'dependency license');
      await writeFile(join(packaged, '.env'), 'packaged user setting');
      const result = runPortable(packaged, ['caption with spaces', '--fail'], root);
      assert.equal(result.error, undefined, `${extension}: ${result.error}`);
      assert.equal(result.status, 17, result.stderr);
      assert.deepEqual(JSON.parse(result.stdout), {
        caption: 'dependency loaded', setting: 'packaged user setting', args: ['caption with spaces', '--fail'],
      });
    }
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
