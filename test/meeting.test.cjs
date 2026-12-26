'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),g=require('../game.cjs');
const app=require('node:fs').readFileSync(require.resolve('../public/app.js'),'utf8');
test('教学使用独立编排的八席，不调用房间和战绩接口',()=>{
 const body=app.slice(app.indexOf('function teach(step)'),app.lastIndexOf("if(!dialog.open)dialog.showModal()"));
 assert(body.includes('zhuge'));assert.doesNotMatch(body,/roomClient|localStorage|sessionStorage|logCareer/);
});
