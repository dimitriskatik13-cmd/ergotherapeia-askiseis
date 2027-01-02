import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync,existsSync,statSync} from 'node:fs';
const source=readFileSync(new URL('../sw.js',import.meta.url),'utf8');
function load(caches){const events={};const context=vm.createContext({self:{addEventListener:(n,cb)=>events[n]=cb,skipWaiting:async()=>{},clients:{claim:async()=>{}}},caches,Request});vm.runInContext(source,context);return {events,context};}
test('every offline shell asset exists and cache name is newer than production v19',()=>{
 const {context}=load({});const assets=vm.runInContext('ASSETS',context);
 for(const path of assets){const url=new URL(path==='./'?'../index.html':'../'+path,import.meta.url);assert.ok(existsSync(url)&&statSync(url).size>0,path);}
 assert.notEqual(vm.runInContext('CACHE',context),'synoida-grafo-v19');
});
test('activation deletes only older caches of this app',async()=>{
 const removed=[];const {events}=load({keys:async()=>['synoida-grafo-v19','synoida-grafo-v20-rc1','synoida-grafo-v20-rc2','synoida-grafo-v20-rc3','synoida-grafo-v20-rc4','synoida-grafo-v20-rc5','synoida-grafo-v20','synoida-grafo-v21','synoida-grafo-v22','synoida-grafo-v23','synoida-grafo-v24','synoida-grafo-v25','synoida-grafo-v26','synoida-grafo-v27','synoida-grafo-v28','synoida-grafo-v29','synoida-grafo-v31','synoida-grafo-v32','synoida-grafo-v33','synoida-grafo-v34','synoida-grafo-v35','synoida-grafo-v36','synoida-grafo-v37','synoida-grafo-v38','synoida-grafo-v39','synoida-grafo-v40','synoida-grafo-v41','synoida-grafo-v42','synoida-other-v3','unrelated'],delete:async k=>removed.push(k)});
 let p;events.activate({waitUntil:promise=>p=promise});await p;
 assert.deepEqual(removed,['synoida-grafo-v19','synoida-grafo-v20-rc1','synoida-grafo-v20-rc2','synoida-grafo-v20-rc3','synoida-grafo-v20-rc4','synoida-grafo-v20-rc5','synoida-grafo-v20','synoida-grafo-v21','synoida-grafo-v22','synoida-grafo-v23','synoida-grafo-v24','synoida-grafo-v25','synoida-grafo-v26','synoida-grafo-v27','synoida-grafo-v28','synoida-grafo-v29','synoida-grafo-v31','synoida-grafo-v32','synoida-grafo-v33','synoida-grafo-v34','synoida-grafo-v35','synoida-grafo-v36','synoida-grafo-v37','synoida-grafo-v38','synoida-grafo-v39','synoida-grafo-v40','synoida-grafo-v41']);
});
function installing(fetch){const stored=new Map(),events={};
 const context=vm.createContext({self:{addEventListener:(n,cb)=>events[n]=cb,skipWaiting:async()=>{stored.active=true;}},caches:{open:async()=>({put:async(u,r)=>stored.set(u,r)})},Request:class{constructor(url,init){this.url=url;this.cache=init.cache;}},Response,fetch});
 vm.runInContext(source,context);let p;events.install({waitUntil:promise=>p=promise});return {p,stored};}
test('installation asks the server again and stores files that Safari must not reuse after an update',async()=>{
 const asked=[];const {p,stored}=installing(async r=>{asked.push(r.cache);return new Response('x',{headers:{'Content-Type':'text/javascript','Cache-Control':'max-age=600'}});});
 await p;assert.ok(asked.length>90&&asked.every(mode=>mode==='no-cache'));assert.equal(stored.size,asked.length);assert.equal(stored.active,true);
 for(const file of stored.values()){assert.equal(file.headers.get('Cache-Control'),'no-cache');assert.equal(file.headers.get('Content-Type'),'text/javascript');}
});
test('one missing file cancels the whole update and stores nothing',async()=>{
 const {p,stored}=installing(async r=>new Response('x',{status:r.url==='js/word.js'?404:200}));
 await assert.rejects(p,/404 js\/word\.js/);assert.equal(stored.size,0);assert.notEqual(stored.active,true);
});
test('a link with extra «?…» still opens the stored page, other files stay exact',async()=>{
 const {events}=(()=>{const asked=[];const loaded=load({match:async(req,options)=>{asked.push(options.ignoreSearch);return new Response('ok');}});loaded.context.URL=URL;loaded.context.self.location={origin:'https://a.test'};loaded.events.asked=asked;return loaded;})();
 for(const mode of ['navigate','cors']){let p;events.fetch({request:{method:'GET',url:'https://a.test/x?fbclid=1',mode,cache:'default'},respondWith:r=>p=r});await p;}
 assert.deepEqual(events.asked,[true,false]);
});
