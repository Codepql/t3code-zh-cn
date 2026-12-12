import assert from 'node:assert/strict';
import test from 'node:test';
import { archive, localizeArchive, settingsCatalog } from '../src/core/lib.mjs';

function asar(files) {
  const tree = {files:{}}, parts=[];
  let offset=0;
  for (const [name, source] of Object.entries(files)) {
    const bytes=Buffer.from(source);
    tree.files[name]={size:bytes.length,offset:String(offset)};
    offset+=bytes.length;
    parts.push(bytes);
  }
  const json=Buffer.from(JSON.stringify(tree)), payload=Math.ceil((4+json.length)/4)*4;
  const header=Buffer.alloc(12+payload);
  [4,4+payload,payload,json.length].forEach((n,i)=>header.writeUInt32LE(n,i*4));
  json.copy(header,16);
  return Buffer.concat([header,...parts]);
}

const assets='apps/server/dist/client/assets/';
const messages=assets+'messages-AbCd1234.js', en=assets+'en-AbCd1234.js', zh=assets+'zh-AbCd1234.js';
const catalogEn='const d={"1111111111111111":"New workspace","2222222222222222":"Files: {count}","3333333333333333":"Open"};export default d;';
const catalogZh='const d={"1111111111111111":"新工作区","2222222222222222":"文件：{count}","3333333333333333":"打开"};export default d;';
// Minimized 0.1.11 semantics: both plain and React translators bypass catalogs
// in the default-English locale. Metadata carries a source hash and variables.
const runtime=`
  const active='en', defaultLocale='en';
  function hash(source,options){if(source==='Unhashable message')throw Error('Bad ICU');return options.$_hash??({'New workspace':'1111111111111111','Files: {count}':'2222222222222222'}[source]);}
  function marker(source,options){const key=hash(source,{$format:'ICU',...options});return {key};}
  function decode(value){return typeof value==='object'?value:null;}
  function format(source,options={}){return source.replace(/\\{count\\}/g,String(options.count));}
  function translate(value,options={}){let meta=decode(value),opts=typeof meta?.$_source==='string'?meta:options,source=typeof meta?.$_source==='string'?meta.$_source:value,target=active===defaultLocale?undefined:cache.lookupTranslation(active,source,{...opts,$format:'ICU'});return typeof target==='string'?format(target,{...opts,$locale:active,$_fallback:source}):format(source,{...opts,$locale:defaultLocale});}
  function react({source:s,target:t,options:o,sourceLocale:l}){return t==null?format(s,o):format(t,{$_fallback:s,...o});}
  export {translate,react,hash as messageHash};
`;
const rules={dict:{},literalOverrides:{},displayMaps:{},formatters:{},contextTranslations:{}};

test('settings catalog reads the 0.1.14 named exports and skips ambiguous and formatted text', () => {
  const source = asar({
    [en]: `const a="A settings description.",b="Open",c=b,d="Files: {count}";
      export {a as "1111111111111111",b as a222222222222222,c as a333333333333333,d as a444444444444444};`,
    [zh]: `const a="一条设置说明。",b="打开",c="开放",d="文件：{count}";
      export {a as "1111111111111111",b as a222222222222222,c as a333333333333333,d as a444444444444444};`,
  });
  assert.deepEqual(settingsCatalog(source), { 'A settings description.': '一条设置说明。' });
});

test('settings phrases include 0.1.16 default catalog entries without a named export', () => {
  const catalog = (first, second) => `const a=${JSON.stringify(first)},d={"1111111111111111":a,"2222222222222222":${JSON.stringify(second)}};export {d as default,a as "1111111111111111"};`;
  assert.deepEqual(settingsCatalog(asar({
    [en]: catalog('Thread groups','Find in terminal'),
    [zh]: catalog('会话分组','在终端中查找'),
  })), {'Thread groups':'会话分组','Find in terminal':'在终端中查找'});
});

async function load(source, catalog=catalogZh, runtimeUrl) {
  const url='data:text/javascript;base64,'+Buffer.from(catalog).toString('base64');
  source=source.replace(/(['"])\.\/zh-AbCd1234\.js\1/g,JSON.stringify(url));
  if (runtimeUrl) source=source.replaceAll('"./messages-AbCd1234.js"',JSON.stringify(runtimeUrl));
  return import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'));
}

test('0.1.11 default-English plain and React messages use native Chinese with interpolation',async()=>{
  const original=await load(runtime);
  assert.equal(original.translate('New workspace'),'New workspace');
  const result=localizeArchive(asar({[messages]:runtime,[en]:catalogEn,[zh]:catalogZh,'untouched.txt':'keep'}),rules);
  assert.ok(result.patched,'native message runtime must be localized even with an empty legacy dictionary');
  assert.deepEqual(result.skipped,[]);
  const patched=archive(result.patched), module=await load(patched.read(messages).toString());
  assert.equal(module.translate('New workspace'),'新工作区');
  assert.equal(module.translate('Files: {count}',{count:3}),'文件：3');
  assert.equal(module.translate({$_source:'Open',$_hash:'3333333333333333'}),'打开');
  assert.equal(module.react({source:'Files: {count}',options:{count:5}}),'文件：5');
  assert.equal(module.translate('Unknown message'),'Unknown message');
  assert.equal(module.translate('Unhashable message'),'Unhashable message');
  assert.equal(patched.read(zh).toString(),catalogZh);
  assert.equal(patched.read('untouched.txt').toString(),'keep');
  assert.match(patched.read(messages).toString(),/__t3zhCommandLabelsNative/);
});

test('older builds without a native Chinese catalog keep existing behavior',()=>{
  const result=localizeArchive(asar({[messages]:runtime,[en]:catalogEn}),rules);
  assert.equal(result.patched,null);
  assert.deepEqual(result.skipped,[]);
});

test('0.1.16 renders compiled trees and JSX by hash, preserving slots and other locales', async () => {
  const compiled = `
    function format(source,target,values,formats,locale,sourceLocale,hash,maxChars) {
      return {tree:target??source,values,formats,locale};
    }
    export function translate(msg, values={}, formats=msg.$_formats??{}, locale, lookupTranslation) {
      let tree=msg.$_tree, hash=msg.$_hash, target;
      if(lookupTranslation) target=lookupTranslation(tree,{hash});
      return format(tree,target,values,formats,locale,lookupTranslation?'en':locale,hash,msg.maxChars);
    }
    export function renderer(){
      function render({taggedSourceChildren:children,targetJsxChildren:target,locale,defaultLocale,shouldTranslate,hash}){
        return {children,target,locale,shouldTranslate};
      }
      return render;
    }`;
  const chinese = 'export default {"1111111111111111":"终端搜索","2222222222222222":[["count"]," 个会话"],"3333333333333333":"Open"};';
  const moved = assets + 'diffRendering-XyZ12345.js';
  const result = localizeArchive(asar({[moved]:compiled,[zh]:chinese,[en]:catalogEn}), {...rules,dict:{Open:'打开'}});
  assert.deepEqual(result.nativeWarnings, []);
  assert.equal(result.nativeMessageCount, 3);
  const mod = await load(archive(result.patched).read(moved).toString(), chinese);
  const msg = {$_tree:'Find in terminal',$_hash:'1111111111111111'};
  assert.equal(mod.translate(msg, {}, {}, 'en').tree, '终端搜索');
  assert.equal(mod.translate(msg, {}, {}, 'fr', ()=>'Recherche').tree, 'Recherche');
  assert.equal(mod.translate({...msg,$_hash:'missing'}, {}, {}, 'en').tree, msg.$_tree);
  assert.equal(mod.translate({...msg,$_hash:'3333333333333333'}, {}, {}, 'en').tree, '打开');
  const values = {count:4}, formats = {count:'number'};
  assert.deepEqual(mod.translate({$_tree:[['count'],' threads'],$_hash:'2222222222222222',$_formats:formats},values,undefined,'en'),
    {tree:[['count'],' 个会话'],values,formats,locale:'zh'});
  const child = {onClick(){}};
  const props = {taggedSourceChildren:[child],targetJsxChildren:null,locale:'en',defaultLocale:'en',shouldTranslate:false,hash:'2222222222222222'};
  const rich = mod.renderer()(props);
  assert.equal(rich.children[0],child);
  assert.deepEqual(rich.target,[['count'],' 个会话']);
  assert.equal(rich.shouldTranslate,true);
  assert.equal(mod.renderer()({...props,hash:'missing'}).shouldTranslate,false);
});

test('partial catalogs translate each available message and use the dictionary before falling back',async()=>{
  const partial='const d={"1111111111111111":"新工作区"};export default d;';
  const moved=assets+'different-chunk-AbCd1234.js';
  const result=localizeArchive(asar({[moved]:runtime,[en]:catalogEn,[zh]:partial}),{...rules,dict:{Open:'打开'}});
  const module=await load(archive(result.patched).read(moved).toString(),partial);
  assert.equal(result.nativeMessageCount,2);
  assert.equal(module.translate('New workspace'),'新工作区');
  assert.equal(module.translate('Files: {count}',{count:3}),'Files: 3');
  assert.equal(module.translate({$_source:'Open',$_hash:'3333333333333333'}),'打开');
  assert.deepEqual(result.skipped,[]);
});

test('unrecognized native runtime is reported while static translations still apply',()=>{
  const incompatible=runtime.replace('lookupTranslation','renamedTranslation').replace('sourceLocale:l','locale:l');
  const result=localizeArchive(asar({[messages]:incompatible+'export const label={title:"Open"};',[en]:catalogEn,[zh]:catalogZh}),
    {...rules,dict:{Open:'打开'}});
  const patched=archive(result.patched).read(messages).toString();
  assert.match(patched,/title:"打开"/);
  assert.doesNotMatch(patched,/__t3zhCommandLabelsNative/);
  assert.equal(result.nativeWarnings[0].path,messages);
  assert.match(result.nativeWarnings[0].reason,/原生消息函数结构不匹配/);
});

test('rich message lookup feeds the original renderer and leaves missing entries alone',async()=>{
  const rich=assets+'moved-renderer-AbCd1234.js';
  const catalog='export default {"4444444444444444":["打开 ",{"i":1}]};';
  const renderer=`
    import {messageHash} from "./messages-AbCd1234.js";
    function snapshot() { return undefined; }
    function render(props) { return props; }
    export function component(source, options) {
      const locale="en", shouldTranslate=false, children=[source],
        target=snapshot({locale,message:source,options}),
        result=render({taggedSourceChildren:children,targetJsxChildren:target,locale,shouldTranslate,hash:options.$_hash});
      return result;
    }`;
  const result=localizeArchive(asar({[messages]:runtime,[zh]:catalog,[rich]:renderer}),rules);
  assert.deepEqual(result.nativeWarnings,[]);
  assert.equal(result.nativeRichTextCount,1);
  const moduleUrl='data:text/javascript;base64,'+Buffer.from(runtime).toString('base64');
  const module=await load(archive(result.patched).read(rich).toString(),catalog,moduleUrl);
  const child={onClick(){}};
  const localized=module.component(child,{$_hash:'4444444444444444'});
  assert.deepEqual(localized.targetJsxChildren,['打开 ',{i:1}]);
  assert.equal(localized.taggedSourceChildren[0],child);
  assert.equal(localized.locale,'zh');
  assert.equal(localized.shouldTranslate,true);
  const unmatched=module.component(child,{$_hash:'missing'});
  assert.equal(unmatched.shouldTranslate,false);
  assert.equal(unmatched.locale,'en');
});
