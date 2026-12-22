import {readFile, writeFile} from 'node:fs/promises';
import {webEngine} from '../online/scripts/engine.mjs';

const root = new URL('../', import.meta.url);
const read = (name, encoding = 'utf8') => readFile(new URL(name, root), encoding);
const [template, css, portrait, rules, adapter, app, manifest] = await Promise.all([
  read('public/index.html'), read('public/styles.css'), read('public/lubu.webp', 'base64'),
  read('game.cjs'), read('scripts/solo-client.js'), read('public/app.js'), read('package.json')
]);
const {version} = JSON.parse(manifest);
const script = `(() => {
'use strict';
const VERSION = ${JSON.stringify(version)};
const game = ${webEngine(rules)};
${adapter}
${app}
})();`;

// Only trusted build inputs are included. No active seats, server data, or HTTP client.
const policy = "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; connect-src 'none'; base-uri 'none'; form-action 'none'";
const styles = css.replace(/url\(\s*['"]?\/lubu\.webp['"]?\s*\)/, () => `url('data:image/webp;base64,${portrait}')`);
if (styles === css || styles.includes('/lubu.webp') || /<\/style/i.test(styles)) throw Error('请核对吕布立绘的样式路径');
const page = template
  .replace(/<title>[^<]*<\/title>/, '<title>三国密议 单人试玩</title>')
  .replace(/<link\b[^>]*href="\/lubu\.webp"[^>]*>/, '')
  .replace(/<link\b[^>]*href="\/styles\.css"[^>]*>/, () => `<meta http-equiv="Content-Security-Policy" content="${policy}">\n<style>${styles}</style>`)
  .replace(/<script\b[^>]*src="\/(?:client|app)\.js"[^>]*><\/script>/g, '')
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
