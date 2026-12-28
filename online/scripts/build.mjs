import {readFile,mkdir,writeFile,cp} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {webEngine} from './engine.mjs';
const root=path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const {version} = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8'));
const engine=webEngine(await readFile(path.join(root,'game.cjs'),'utf8'));
const assets = {};
for (const [route, file, mime] of [
  ['/', 'index.html', 'text/html'],
  ['/qr.js', 'qr.js', 'text/javascript'],
  ['/client.js', 'client.js', 'text/javascript'],
  ['/replay.js','replay.js','text/javascript'],
  ['/app.js', 'app.js', 'text/javascript'],
  ['/styles.css', 'styles.css', 'text/css']
]) {
  assets[route] = {body: await readFile(path.join(root, 'public', file), 'utf8'), mime: mime + '; charset=utf-8'};
}
for (const [route, file, mime] of [
  ['/lubu.webp', 'lubu.webp', 'image/webp'],
  ['/camp.webp', 'camp.webp', 'image/webp'],
  ['/faces0.webp','faces0.webp','image/webp'],
  ['/faces1.webp','faces1.webp','image/webp'],
  ['/pose0.webp','pose0.webp','image/webp'],
  ['/pose1.webp','pose1.webp','image/webp'],
  ['/pose2.webp','pose2.webp','image/webp'],
  ['/pose3.webp','pose3.webp','image/webp'],
  ['/audio/voices/doubt19.mp3','audio/voices/doubt19.mp3','audio/mpeg'],
  ['/audio/voices/defense19.mp3','audio/voices/defense19.mp3','audio/mpeg'],
  ['/faces3.webp','faces3.webp','image/webp'],
  ['/faces2.webp','faces2.webp','image/webp'],
  ...['overture','day','night','vote','ally','spy'].map(key=>[`/audio/score/${key}.mp3`,`audio/score/${key}.mp3`,'audio/mpeg']),
  ['/heroes/zhao.webp', 'heroes/zhao.webp', 'image/webp'],
  ['/audio/voices/zhao.mp3', 'audio/voices/zhao.mp3', 'audio/mpeg'],
  ['/heroes/zhou.webp', 'heroes/zhou.webp', 'image/webp'],
  ['/audio/voices/zhou.mp3', 'audio/voices/zhou.mp3', 'audio/mpeg'],
  ['/heroes/guo.webp', 'heroes/guo.webp', 'image/webp'],
  ['/audio/voices/guo.mp3', 'audio/voices/guo.mp3', 'audio/mpeg'],
  ['/heroes/xiang.webp', 'heroes/xiang.webp', 'image/webp'],
  ['/heroes/xun.webp', 'heroes/xun.webp', 'image/webp'],
  ['/heroes/huang.webp', 'heroes/huang.webp', 'image/webp'],
  ['/heroes/jia.webp', 'heroes/jia.webp', 'image/webp'],
  ['/heroes/sun.webp', 'heroes/sun.webp', 'image/webp'],
  ['/audio/voices/xiang.mp3', 'audio/voices/xiang.mp3', 'audio/mpeg'],
  ['/audio/voices/xun.mp3', 'audio/voices/xun.mp3', 'audio/mpeg'],
  ['/audio/voices/huang.mp3', 'audio/voices/huang.mp3', 'audio/mpeg'],
  ['/audio/voices/jia.mp3', 'audio/voices/jia.mp3', 'audio/mpeg'],
  ['/audio/voices/sun.mp3', 'audio/voices/sun.mp3', 'audio/mpeg'],
  ['/heroes/cao.webp', 'heroes/cao.webp', 'image/webp'],
  ['/heroes/guan.webp', 'heroes/guan.webp', 'image/webp'],
  ['/heroes/liu.webp', 'heroes/liu.webp', 'image/webp'],
  ['/heroes/zhuge.webp', 'heroes/zhuge.webp', 'image/webp'],
  ['/heroes/sima.webp', 'heroes/sima.webp', 'image/webp'],
  ['/heroes/zhang.webp', 'heroes/zhang.webp', 'image/webp'],
  ['/heroes/diao.webp', 'heroes/diao.webp', 'image/webp'],
  ['/audio/voices/lv.mp3', 'audio/voices/lv.mp3', 'audio/mpeg'],
  ['/audio/voices/cao.mp3', 'audio/voices/cao.mp3', 'audio/mpeg'],
  ['/audio/voices/diao_hit.mp3', 'audio/voices/diao_hit.mp3', 'audio/mpeg'],
  ['/audio/voices/diao_miss.mp3', 'audio/voices/diao_miss.mp3', 'audio/mpeg'],
  ['/audio/voices/liu.mp3', 'audio/voices/liu.mp3', 'audio/mpeg'],
  ['/audio/voices/zhuge.mp3', 'audio/voices/zhuge.mp3', 'audio/mpeg'],
  ['/audio/voices/sima.mp3', 'audio/voices/sima.mp3', 'audio/mpeg'],
  ['/audio/voices/guan.mp3', 'audio/voices/guan.mp3', 'audio/mpeg'],
  ['/audio/voices/zhang.mp3', 'audio/voices/zhang.mp3', 'audio/mpeg']
]) {
  assets[route] = {base64: await readFile(path.join(root, 'public', file), 'base64'), mime};
}
const handler=await readFile(path.join(root,'worker','handler.mjs'),'utf8');
const bundle=`const game=${engine};\nconst VERSION=${JSON.stringify(version)};\nconst ASSETS=${JSON.stringify(assets)};\n${handler}`;
await mkdir(path.join(root,'dist','server'),{recursive:true});await mkdir(path.join(root,'dist','.openai'),{recursive:true});
await writeFile(path.join(root,'dist','server','index.js'),bundle);
await cp(path.join(root,'.openai','hosting.json'),path.join(root,'dist','.openai','hosting.json'));
await cp(path.join(root,'drizzle'),path.join(root,'dist','drizzle'),{recursive:true});
console.log(`Built Worker ESM with ${Object.keys(assets).length} embedded assets and D1 migrations.`);
