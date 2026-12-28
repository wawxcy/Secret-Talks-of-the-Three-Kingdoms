import {readFile, writeFile} from 'node:fs/promises';
import {webEngine} from '../online/scripts/engine.mjs';

const root = new URL('../', import.meta.url);
const read = (name, encoding = 'utf8') => readFile(new URL(name, root), encoding);
const heroAssets = [
  ['/faces0.webp','public/faces0.webp','image/webp'],
  ['/faces1.webp','public/faces1.webp','image/webp'],
  ['/pose0.webp','public/pose0.webp','image/webp'],
  ['/pose1.webp','public/pose1.webp','image/webp'],
  ['/pose2.webp','public/pose2.webp','image/webp'],
  ['/pose3.webp','public/pose3.webp','image/webp'],
  ['/faces3.webp','public/faces3.webp','image/webp'],
  ['/faces2.webp','public/faces2.webp','image/webp'],
  ['/camp.webp', 'public/camp.webp', 'image/webp'],
  ['/lubu.webp', 'public/lubu.webp', 'image/webp'],
  ['/heroes/zhao.webp', 'public/heroes/zhao.webp', 'image/webp'],
  ['/heroes/zhou.webp', 'public/heroes/zhou.webp', 'image/webp'],
  ['/heroes/guo.webp', 'public/heroes/guo.webp', 'image/webp'],
  ['/heroes/xiang.webp', 'public/heroes/xiang.webp', 'image/webp'],
  ['/heroes/xun.webp', 'public/heroes/xun.webp', 'image/webp'],
  ['/heroes/huang.webp', 'public/heroes/huang.webp', 'image/webp'],
  ['/heroes/jia.webp', 'public/heroes/jia.webp', 'image/webp'],
  ['/heroes/sun.webp', 'public/heroes/sun.webp', 'image/webp'],
  ['/heroes/cao.webp', 'public/heroes/cao.webp', 'image/webp'],
  ['/heroes/guan.webp', 'public/heroes/guan.webp', 'image/webp'],
  ['/heroes/liu.webp', 'public/heroes/liu.webp', 'image/webp'],
  ['/heroes/zhuge.webp', 'public/heroes/zhuge.webp', 'image/webp'],
  ['/heroes/sima.webp', 'public/heroes/sima.webp', 'image/webp'],
  ['/heroes/zhang.webp', 'public/heroes/zhang.webp', 'image/webp'],
  ['/heroes/diao.webp', 'public/heroes/diao.webp', 'image/webp']
];
const voiceKeys = ['doubt19','defense19','xiang','xun','huang','jia','zhao','zhou','guo','sun','lv', 'cao', 'diao_hit', 'diao_miss', 'liu', 'zhuge', 'sima', 'guan', 'zhang'];
const [template, css, rules, adapter, app, manifest, ...binData] = await Promise.all([
  read('public/index.html'), read('public/styles.css'),
  read('game.cjs'), read('scripts/solo-client.js'), read('public/app.js'), read('package.json'),
  ...heroAssets.map(([, file]) => read(file, 'base64')),
  ...voiceKeys.map(key => read(`public/audio/voices/${key}.mp3`, 'base64'))
]);
const artData = binData.slice(0, heroAssets.length);
const score = Object.fromEntries(await Promise.all(['overture','day','night','vote','ally','spy'].map(async key=>
  [key,'data:audio/mpeg;base64,'+await read('public/audio/score/'+key+'.mp3','base64')])));
const voiceData = binData.slice(heroAssets.length);
const voiceAssets = Object.fromEntries(voiceKeys.map((key, i) => [key, `data:audio/mpeg;base64,${voiceData[i]}`]));
const {version} = JSON.parse(manifest);
// Separate deterministic decision stream for counterfactual games. No live room ever uses it.
const replaySource=await read('scripts/continue.js');
const replayEngine=webEngine(rules.split('module.exports=')[0]+replaySource+'\nmodule.exports={continueAfterVote};')
  .replace(/function randomInt\(max\) \{[\s\S]*?\n\}/,()=>`function randomInt(max){seed=(Math.imul(seed,1664525)+1013904223)>>>0;return Math.floor(seed/4294967296*max)}`);
if(!replayEngine.includes('return {continueAfterVote}'))throw Error('校验推演引擎导出');
const replayScript='// Generated from game.cjs and scripts/continue.js by build-solo.mjs\nfunction replayBattle(view,branch){let seed=4901+branch.fork.day;const sim='+replayEngine+';return sim.continueAfterVote(view,branch)}\n';
for(const file of ['public/replay.js','online/public/replay.js']){
  if(process.argv.includes('--check')){
    if((await read(file)).replaceAll('\r\n','\n')!==replayScript.replaceAll('\r\n','\n'))throw Error('请重新构建推演脚本');
  }else await writeFile(new URL(file,root),replayScript);
}
const script = `(() => {
'use strict';
const VERSION = ${JSON.stringify(version)};
const VOICE_ASSETS = ${JSON.stringify(voiceAssets)};
const SCORE_ASSETS = ${JSON.stringify(score)};
const game = ${webEngine(rules)};
${adapter}
${replayScript}
${app}
})();`;

// Only trusted build inputs are included. No active seats, server data, or HTTP client.
const policy = "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; media-src data:; connect-src 'none'; base-uri 'none'; form-action 'none'";
let styles = css;
for (let i = 0; i < heroAssets.length; i++) {
  const [urlPath, , mime] = heroAssets[i];
  const pattern = new RegExp(`url\\(\\s*['"]?${urlPath.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}['"]?\\s*\\)`, 'g');
  const next = styles.replace(pattern, () => `url('data:${mime};base64,${artData[i]}')`);
  if (next === styles || next.includes(urlPath)) throw Error(`请核对武将立绘的样式路径：${urlPath}`);
  styles = next;
}
if (/<\/style/i.test(styles)) throw Error('样式包含非法闭合标签');
const page = template
  .replace(/<title>[^<]*<\/title>/, '<title>三国密议 单人试玩</title>')
  .replace(/<link\b[^>]*rel="preload"[^>]*>/g, '')
  .replace(/<link\b[^>]*href="\/styles\.css"[^>]*>/, () => `<meta http-equiv="Content-Security-Policy" content="${policy}">\n<style>${styles}</style>`)
  .replace(/[ \t]*<script\b[^>]*src="\/(?:client|app|replay|qr)\.js"[^>]*><\/script>/g, '')
  .replace('</body>', () => `<script>${script.replace(/<\/script/gi, '<\\/script')}</script>\n</body>`);
if (!page.includes(policy) || !page.includes('<script>') || /<(?:script|link|img)\b[^>]*\b(?:src|href)=["'](?!data:)/i.test(page)) {
  throw Error('入口模板已变化，请核对样式与脚本是否已全部内嵌');
}
if (process.argv.includes('--check')) {
  const saved = await read('试玩入口.html').catch(error => {
    if (error.code !== 'ENOENT') throw error;
    return '';
  });
  if (saved.replaceAll('\r\n', '\n') !== page.replaceAll('\r\n', '\n')) {
    throw Error('试玩入口.html 和游戏源码不一致，请先运行 npm run solo，再重新自测。');
  }
  console.log(`三国密议 V${version} 离线试玩页与当前源码一致。`);
} else {
  await writeFile(new URL('试玩入口.html', root), page);
  console.log(`三国密议 V${version} 离线单人试玩已生成：试玩入口.html`);
}
