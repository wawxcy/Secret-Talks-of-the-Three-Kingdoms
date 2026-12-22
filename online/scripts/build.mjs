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
assets['/lubu.webp'] = {base64: await readFile(path.join(root, 'public', 'lubu.webp'), 'base64'), mime: 'image/webp'};
const handler=await readFile(path.join(root,'worker','handler.mjs'),'utf8');
const bundle=`const game=${engine};\nconst VERSION=${JSON.stringify(version)};\nconst ASSETS=${JSON.stringify(assets)};\n${handler}`;
await mkdir(path.join(root,'dist','server'),{recursive:true});await mkdir(path.join(root,'dist','.openai'),{recursive:true});
await writeFile(path.join(root,'dist','server','index.js'),bundle);
await cp(path.join(root,'.openai','hosting.json'),path.join(root,'dist','.openai','hosting.json'));
await cp(path.join(root,'drizzle'),path.join(root,'dist','drizzle'),{recursive:true});
console.log(`Built Worker ESM with ${Object.keys(assets).length} embedded assets and D1 migrations.`);
