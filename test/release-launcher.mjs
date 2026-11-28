import { spawnSync } from 'node:child_process';
import { join } from 'node:path';

// 実際のOSランチャーを別の作業ディレクトリから、外部ランタイムなしで実行する。
export function runPortable(packaged, args, cwd) {
  const env = { ...process.env, NODE_OPTIONS: '' };
  for (const key of Object.keys(env)) if (key.toLowerCase() === 'path') delete env[key];
  env.PATH = '';
  const options = { cwd, env, encoding: 'utf8', timeout: 5000 };
  if (process.platform === 'win32') {
    const command = `""${join(packaged, 'start.cmd')}" ${args.map(arg => `"${arg}"`).join(' ')}"`;
    return spawnSync(process.env.ComSpec, ['/d', '/s', '/c', command], { ...options, windowsVerbatimArguments: true });
  }
  return spawnSync(join(packaged, 'start.sh'), args, options);
}
