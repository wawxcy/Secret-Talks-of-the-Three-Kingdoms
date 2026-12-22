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
  ['/client.js', 'client.js', 'text/javascript'],
  ['/app.js', 'app.js', 'text/javascript'],
  ['/styles.css', 'styles.css', 'text/css']
]) {
  assets[route] = {body: await readFile(path.join(root, 'public', file), 'utf8'), mime: mime + '; charset=utf-8'};
}
for (const [route, file, mime] of [
  ['/lubu.webp', 'lubu.webp', 'image/webp'],
  ['/heroes/cao.webp', 'heroes/cao.webp', 'image/webp'],
  ['/heroes/guan.webp', 'heroes/guan.webp', 'image/webp'],
  ['/heroes/liu.webp', 'heroes/liu.webp', 'image/webp'],
  ['/heroes/zhuge.webp', 'heroes/zhuge.webp', 'image/webp'],
  ['/heroes/sima.webp', 'heroes/sima.webp', 'image/webp'],
  ['/heroes/zhang.webp', 'heroes/zhang.webp', 'image/webp'],
  ['/heroes/diao.webp', 'heroes/diao.webp', 'image/webp']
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
