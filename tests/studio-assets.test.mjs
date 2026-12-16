import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {isStudioAsset} from '../desktop/studio-assets.cjs';

test('every transitively imported Studio module is allowed and present',async()=>{
  const entry=new URL('atlas://studio/studio/index.html');
  const read=async url=>{
    assert.equal(url.protocol,entry.protocol);
    assert.equal(url.hostname,entry.hostname);
    assert.ok(isStudioAsset(url.pathname),url.pathname+' missing in Electron protocol');
    return readFile(new URL('../src'+url.pathname,import.meta.url),'utf8');
  };
  const html=await read(entry);
  const todo=new Set([...html.matchAll(/<script[^>]+src=["']([^"']+)["']/g)].map(m=>new URL(m[1],entry).href));
  assert.ok(todo.has('atlas://studio/studio/studio.mjs'));
  for(const href of todo){
    const code=await read(new URL(href));
    for(const m of code.matchAll(/(?:\bfrom\s*|\bimport\s*\(?\s*)["'](\.{1,2}\/[^"']+)["']/g))
      todo.add(new URL(m[1],href).href);
  }
  assert.ok(todo.has('atlas://studio/core/quick-link.mjs'));
  assert.ok(todo.has('atlas://studio/studio/selection-panel.mjs'));
});
test('Studio asset access remains restricted to exact renderer paths',()=>{
  for(const path of ['/core/container.mjs','/desktop/main.cjs','/studio/../desktop/preload.cjs','/core/ids.mjs/','/studio/unknown.mjs'])
    assert.equal(isStudioAsset(path),false);
});
