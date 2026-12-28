'use strict';

// Run from any directory. The HTTP suite uses a temporary room file, the Worker an in-memory database.
const {spawnSync} = require('node:child_process');
const {readFileSync} = require('node:fs');
const {resolve} = require('node:path');
const root = resolve(__dirname, '..');

function run(title, script, ...args) {
  console.log(`\n▶ ${title}`);
  const child = spawnSync(process.execPath, ['--no-warnings', script, ...args], {
    cwd: root, stdio: ['ignore', 'pipe', 'inherit'], encoding: 'utf8'
  });
  if (child.error) throw child.error;
  if (child.status !== 0) {
    process.stderr.write(child.stdout);
    process.exit(child.status || 1);
  }
  const summary = child.stdout.split(/\r?\n/).filter(line => /^(?:#|ℹ) (tests|pass|fail|skipped|cancelled|todo) /.test(line));
  console.log(summary.length ? summary.join('  ') : child.stdout.trim());
}

if (!process.getBuiltinModule?.('node:sqlite')) throw new Error('完整自测需要支持 node:sqlite 的 Node.js 22.13 或更高版本。');
if (require('../package.json').version !== require('../online/package.json').version) throw new Error('本机和远程版的版本号不一致。');
for (const file of [
  'public/camp.webp',
  'public/faces0.webp',
  'public/faces1.webp',
  'public/pose0.webp',
  'public/pose1.webp',
  'public/pose2.webp',
  'public/pose3.webp',
  'public/audio/voices/doubt19.mp3',
  'public/audio/voices/defense19.mp3',
  'public/faces3.webp',
  'public/faces2.webp',
  ...['overture','day','night','vote','ally','spy'].map(key=>'public/audio/score/'+key+'.mp3'),
  'game.cjs', 'public/app.js', 'public/client.js', 'public/qr.js', 'public/styles.css', 'public/index.html', 'public/lubu.webp',
  'public/heroes/zhao.webp','public/audio/voices/zhao.mp3',
  'public/heroes/zhou.webp','public/audio/voices/zhou.mp3',
  'public/heroes/guo.webp','public/audio/voices/guo.mp3',
  'public/heroes/xiang.webp','public/audio/voices/xiang.mp3',
  'public/heroes/xun.webp','public/audio/voices/xun.mp3',
  'public/heroes/huang.webp','public/audio/voices/huang.mp3',
  'public/heroes/jia.webp','public/audio/voices/jia.mp3',
  'public/heroes/sun.webp','public/audio/voices/sun.mp3',
  'public/heroes/cao.webp', 'public/heroes/guan.webp', 'public/heroes/liu.webp', 'public/heroes/zhuge.webp',
  'public/heroes/sima.webp', 'public/heroes/zhang.webp', 'public/heroes/diao.webp',
  'public/audio/voices/lv.mp3', 'public/audio/voices/cao.mp3', 'public/audio/voices/diao_hit.mp3',
  'public/audio/voices/diao_miss.mp3', 'public/audio/voices/liu.mp3', 'public/audio/voices/zhuge.mp3',
  'public/audio/voices/sima.mp3', 'public/audio/voices/guan.mp3', 'public/audio/voices/zhang.mp3'
]) {
  if (!readFileSync(resolve(root, file)).equals(readFileSync(resolve(root, 'online', file)))) {
    throw new Error(`本机和远程版的 ${file} 不一致，请核对两份源码后重新自测。`);
  }
}
run('检查离线单人试玩页', 'scripts/build-solo.mjs', '--check');
run('规则、本机多人对局、断线重试、离线试玩和界面', 'test/run.cjs');
run('构建远程版本地测试包', 'online/scripts/build.mjs');
run('远程服务与数据库模拟', 'online/test/remote.test.mjs');
run('连续整局模拟与原席重开', 'test/simulate.cjs');
run('自动主持整局模拟与原席重开', 'test/simulate-auto.cjs');
run('智能推理演示席整局模拟与原席重开', 'test/simulate-ai.cjs');
console.log(`\n三国密议 V${require('../package.json').version} 自测通过。`);
