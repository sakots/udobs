import { execFileSync } from 'node:child_process';
import { chmod, copyFile, cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { parseArgs } from 'node:util';

if (!['win32', 'linux'].includes(process.platform) || process.arch !== 'x64') {
  throw new Error('配布物の作成はWindows x64またはLinux x64で実行してください。');
}
const windows = process.platform === 'win32';
const { values } = parseArgs({ options: { 'node-root': { type: 'string' } } });
const nodeRoot = resolve(values['node-root'] ?? (windows ? dirname(process.execPath) : resolve(dirname(process.execPath), '..')));
const executable = join(nodeRoot, windows ? 'node.exe' : 'bin/node');
const nodeVersion = execFileSync(executable, ['--version'], { encoding: 'utf8' }).trim();
if (!/^v\d+\.\d+\.\d+$/.test(nodeVersion) || Number(nodeVersion.split('.')[0].slice(1)) < 22) {
  throw new Error('同梱するNode.jsは22以降の公式配布物を指定してください。');
}
// リポジトリ全体をコピーせず、実行に必要なビルド成果物と資料だけを収集する。
const files = [
  'package.json', '.env.example', 'README.md', 'CHANGELOG.md', 'LICENSE',
  'dist/src', 'docs', 'openspec/specs', 'openspec/config.yaml',
];
const { version } = JSON.parse(await readFile('package.json', 'utf8'));
const name = `udobs-${version}-${windows ? 'windows' : 'linux'}-x64`;
const output = resolve('release');
const temporary = await mkdtemp(join(tmpdir(), 'udobs-release-'));

try {
  const staging = join(temporary, name);
  await mkdir(staging);
  for (const file of files) {
    const destination = join(staging, file);
    await mkdir(dirname(destination), { recursive: true });
    await cp(file, destination, { recursive: true });
  }
  // 現在の本番依存はundiciだけで、推移的な依存はない。pnpmのリンク先を実体化する。
  await cp('node_modules/undici', join(staging, 'node_modules/undici'), { recursive: true, dereference: true });
  await mkdir(join(staging, 'runtime'));
  const bundledNode = join(staging, 'runtime', windows ? 'node.exe' : 'node');
  await copyFile(executable, bundledNode);
  await copyFile(join(nodeRoot, 'LICENSE'), join(staging, 'runtime/LICENSE'));
  await writeFile(join(staging, 'runtime/VERSION'), `${nodeVersion}\n`);
  const launcher = windows ? 'start.cmd' : 'start.sh';
  await copyFile(`scripts/start-portable.${windows ? 'cmd' : 'sh'}`, join(staging, launcher));
  if (!windows) {
    await chmod(bundledNode, 0o755);
    await chmod(join(staging, launcher), 0o755);
  }
  await mkdir(output, { recursive: true });
  // 既存アーカイブへ追記せず、常に同じ収集内容から作り直す。
  for (const extension of ['zip', 'tar.gz', '7z']) {
    await rm(join(output, `${name}.${extension}`), { force: true });
  }
  const options = { cwd: temporary, stdio: 'inherit' };
  execFileSync('7z', ['a', '-tzip', '-mx=1', join(output, `${name}.zip`), name], options);
  const tar = windows ? join(process.env.SystemRoot, 'System32', 'tar.exe') : 'tar';
  execFileSync(tar, ['-czf', join(output, `${name}.tar.gz`), name], options);
  execFileSync('7z', ['a', '-t7z', '-mx=1', join(output, `${name}.7z`), name], options);
  console.log(`Node.js ${nodeVersion}同梱の配布物を作成しました: ${output}/${name}.{zip,tar.gz,7z}`);
} finally {
  await rm(temporary, { recursive: true, force: true });
}
