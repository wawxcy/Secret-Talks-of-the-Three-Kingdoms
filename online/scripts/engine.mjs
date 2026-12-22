// The Worker and standalone demo both run the server rules with Web Crypto.
export function webEngine(source) {
  const nodeCrypto = "const { randomInt, randomBytes } = require('node:crypto');";
  if (!source.includes(nodeCrypto)) throw Error('Unexpected engine crypto import');
  if (!source.includes('module.exports=')) throw Error('Unexpected engine exports');
  const engine = source.replace(nodeCrypto, `function randomInt(max) {
  const a = new Uint32Array(1), limit = Math.floor(4294967296 / max) * max;
  do { crypto.getRandomValues(a); } while (a[0] >= limit);
  return a[0] % max;
}
function randomBytes(n) {
  const bytes = crypto.getRandomValues(new Uint8Array(n));
  return {toString: () => Array.from(bytes, x => x.toString(16).padStart(2, '0')).join('')};
}`).replace('module.exports=', 'return ');
  return `(()=>{\n${engine}\n})()`;
}
