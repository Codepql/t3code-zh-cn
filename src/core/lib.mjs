import crypto from 'node:crypto';
import { posix as path } from 'node:path';
import parser from '../../vendor/babel-parser.cjs';

export const sha = b => crypto.createHash('sha256').update(b).digest('hex');
export function archive(buffer) {
  const headerSize = buffer.readUInt32LE(4);
  const tree = JSON.parse(buffer.subarray(16, 16 + buffer.readUInt32LE(12)));
  const entries = [];
  function visit(dir, prefix = '') {
    for (const [name, entry] of Object.entries(dir.files || {})) {
      const path = prefix + name;
      if (entry.files) visit(entry, path + '/');
      else entries.push({ path, entry });
    }
  }
  visit(tree);
  const read = path => {
    const e = entries.find(x => x.path === path)?.entry;
    if (!e || e.unpacked || e.link) throw Error('Unsupported archive entry: ' + path);
    return buffer.subarray(8 + headerSize + Number(e.offset), 8 + headerSize + Number(e.offset) + e.size);
  };
  return { tree, entries, read };
}

export function rebuild(original, replacements) {
  const a = archive(original), parts = [];
  let offset = 0;
  for (const { path, entry } of a.entries) {
    if (entry.unpacked || entry.link) continue;
    const bytes = replacements.get(path) ?? a.read(path);
    entry.offset = String(offset);
    entry.size = bytes.length;
    offset += bytes.length;
    parts.push(bytes);
    if (replacements.has(path)) {
      const blockSize = entry.integrity?.blockSize || 4194304;
      const blocks = [];
      for (let i = 0; i < bytes.length; i += blockSize) blocks.push(sha(bytes.subarray(i, i + blockSize)));
      entry.integrity = { algorithm: 'SHA256', hash: sha(bytes), blockSize, blocks };
    }
  }
  const json = Buffer.from(JSON.stringify(a.tree));
  const payloadSize = Math.ceil((4 + json.length) / 4) * 4;
  const header = Buffer.alloc(8 + 4 + payloadSize);
  header.writeUInt32LE(4, 0);
  header.writeUInt32LE(4 + payloadSize, 4);
  header.writeUInt32LE(payloadSize, 8);
  header.writeUInt32LE(json.length, 12);
  json.copy(header, 16);
  return Buffer.concat([header, ...parts]);
}

const uiKeys = new Set(['children', 'title', 'description', 'placeholder', 'label', 'tooltip', 'aria-label', 'aria-description', 'emptyMessage', 'loadingText', 'message', 'detail', 'heading', 'actionLabel', 'confirmLabel', 'triggerLabel', 'detailLabel', 'subtitle', 'buttonLabel', 'cancelLabel', 'submitLabel', 'emptyText', 'errorMessage', 'successMessage']);
// Resolve hashed catalog entries without executing application code.
const isCatalogString = node => node?.type === 'StringLiteral' ||
  node?.type === 'TemplateLiteral' && node.expressions.length === 0;
const catalogText = node => node.type === 'StringLiteral' ? node.value : node.quasis[0].value.cooked;

function catalogNodes(ast, { namedExports = false } = {}) {
  const bindings = new Map();
  for (const statement of ast.program.body) {
    if (statement.type === 'VariableDeclaration') {
      for (const declaration of statement.declarations) {
        if (declaration.id.type === 'Identifier') bindings.set(declaration.id.name, declaration.init);
      }
    }
  }
  if (namedExports) {
    const nodes = new Map();
    const resolve = name => {
      const visited = new Set();
      let value = bindings.get(name);
      while (value?.type === 'Identifier' && !visited.has(value.name)) {
        visited.add(value.name);
        value = bindings.get(value.name);
      }
      return value;
    };
    for (const statement of ast.program.body) {
      if (statement.type !== 'ExportNamedDeclaration' || statement.source) continue;
      for (const specifier of statement.specifiers) {
        const key = specifier.exported?.name ?? specifier.exported?.value;
        const value = resolve(specifier.local?.name);
        if (/^[a-f0-9]{16}$/.test(key) && isCatalogString(value)) nodes.set(key, value);
      }
    }
    if (nodes.size) return nodes;
  }
  let catalog;
  for (const statement of ast.program.body) {
    if (statement.type === 'ExportDefaultDeclaration') catalog = statement.declaration;
    if (statement.type === 'ExportNamedDeclaration') {
      for (const specifier of statement.specifiers) {
        if ((specifier.exported?.name ?? specifier.exported?.value) === 'default') catalog = bindings.get(specifier.local.name);
      }
    }
  }
  if (catalog?.type === 'Identifier') catalog = bindings.get(catalog.name);
  if (catalog?.type !== 'ObjectExpression' || !catalog.properties.length || !catalog.properties.every(p =>
    p.type === 'ObjectProperty' && !p.computed && /^[a-f0-9]{16}$/.test(p.key.name ?? p.key.value))) return new Map();
  const nodes = new Map();
  for (const property of catalog.properties) {
    const value = property.value.type === 'Identifier' ? bindings.get(property.value.name) : property.value;
    if (isCatalogString(value) || value?.type === 'ArrayExpression') nodes.set(property.key.name ?? property.key.value, value);
  }
  return nodes;
}

function walkAst(node, fn) {
  if (!node || typeof node !== 'object') return;
  fn(node);
  for (const [key, value] of Object.entries(node)) {
    if (['loc', 'extra', 'comments', 'tokens'].includes(key)) continue;
    if (Array.isArray(value)) for (const child of value) walkAst(child, fn);
    else if (value && typeof value === 'object') walkAst(value, fn);
  }
}

const moduleFunctions = ast => ast.program.body.map(node =>
  node.type === 'ExportNamedDeclaration' ? node.declaration : node).filter(node => node?.type === 'FunctionDeclaration');

// Compiled messages in 0.1.16 carry a source tree and its hash. Feed the
// matching target to the existing formatter so it retains values and formats.
function messageTreeRuntime(functions, catalogImport, fallback) {
  const compiled = functions.filter(fn => {
    const [message, , formats, locale, lookup] = fn.params;
    const member = formats?.right?.left;
    if (fn.params.length !== 5 || message.type !== 'Identifier' || locale.type !== 'Identifier' ||
        lookup.type !== 'Identifier' || member?.object?.name !== message.name || member.property.name !== '$_formats') return false;
    const locals = fn.body.body.flatMap(statement => statement.declarations ?? []);
    const variable = key => locals.find(({ init }) => init?.object?.name === message.name && init.property.name === key)?.id.name;
    const result = fn.body.body.find(statement => statement.type === 'ReturnStatement')?.argument;
    return result?.type === 'CallExpression' && result.arguments.length === 8 &&
      result.arguments[0].type === 'Identifier' && result.arguments[0].name === variable('$_tree') &&
      result.arguments[4].name === locale.name && result.arguments[6].type === 'Identifier' &&
      result.arguments[6].name === variable('$_hash') &&
      fn.body.body.some(statement => statement.type === 'IfStatement' && statement.test.name === lookup.name);
  });
  if (compiled.length !== 1) return null;

  const fn = compiled[0], [message, , , locale, lookup] = fn.params.map(param => param.name);
  const catalog = PATCH_MARKER + 'Trees', get = catalog + 'Get';
  const edits = [{ start: 0, end: 0, replacement:
    'import ' + catalog + ' from ' + JSON.stringify(catalogImport) + ';\n' +
    'const ' + catalog + 'Fallback=' + JSON.stringify(fallback) + ';\n' +
    'function ' + get + '(key){if(Object.hasOwn(' + catalog + 'Fallback,key))return ' + catalog + 'Fallback[key];' +
    'if(Object.hasOwn(' + catalog + ',key))return ' + catalog + '[key]}\n' }];
  const insert = (node, replacement) => edits.push({ start: node.body.start + 1, end: node.body.start + 1, replacement });
  const target = catalog + 'Target';
  insert(fn, `if(${locale}==="en"){const ${target}=${get}(${message}.$_hash);if(${target}!==undefined){${locale}="zh";${lookup}=()=>${target};}}`);

  // JSX takes a separate rendering path and passes the original React children.
  const prepared = [];
  for (const outer of functions) {
    for (const inner of outer.body.body) {
      if (inner.type !== 'FunctionDeclaration' || inner.params.length !== 1 || inner.params[0].type !== 'ObjectPattern') continue;
      const fields = Object.fromEntries(inner.params[0].properties.filter(p =>
        p.type === 'ObjectProperty' && !p.computed && p.value.type === 'Identifier').map(p => [p.key.name, p.value.name]));
      if (['taggedSourceChildren', 'targetJsxChildren', 'locale', 'defaultLocale', 'shouldTranslate', 'hash'].every(key => fields[key])) {
        prepared.push({ inner, fields });
      }
    }
  }
  if (prepared.length === 1) {
    const { inner, fields: f } = prepared[0];
    insert(inner, `if(${f.locale}==="en"){const ${target}=${get}(${f.hash});if(Array.isArray(${target})){${f.targetJsxChildren}=${target};${f.locale}="zh";${f.shouldTranslate}=true;}}`);
  }
  return { edits, messageTrees: true };
}

// Keep source messages and hashes intact. Choose Chinese at display time.
function nativeRuntime(source, catalogImport, fallback) {
  const ast = parser.parse(source, {sourceType:'module'});
  const functions = moduleFunctions(ast);
  const trees = messageTreeRuntime(functions, catalogImport, fallback);
  if (trees) return trees;
  const plain = functions.filter(fn => {
    let match = false;
    walkAst(fn.body, n => { if (n.type === 'CallExpression' && n.callee.type === 'MemberExpression' && n.callee.property.name === 'lookupTranslation') match = true; });
    return match && fn.params[0]?.type === 'Identifier' && fn.params[1]?.type === 'AssignmentPattern' && fn.params[1].left.type === 'Identifier';
  });
  const react = functions.filter(fn => fn.params.length === 1 && fn.params[0].type === 'ObjectPattern' &&
    ['source','target','options','sourceLocale'].every(key => fn.params[0].properties.some(p => p.key?.name === key && p.value?.type === 'Identifier')));
  const hashes = new Set();
  walkAst(ast, n => {
    if (n.type !== 'CallExpression' || n.callee.type !== 'Identifier' || n.arguments.length !== 2 || n.arguments[1].type !== 'ObjectExpression') return;
    const properties = n.arguments[1].properties;
    if (properties.some(p => p.type === 'SpreadElement') && properties.some(p => (p.key?.name ?? p.key?.value) === '$format' && (p.value?.value === 'ICU' || p.value?.quasis?.[0]?.value.cooked === 'ICU'))) hashes.add(n.callee.name);
  });
  if (hashes.size !== 1) throw Error('原生消息函数结构不匹配，未定位消息哈希函数');
  const hash = [...hashes][0];
  const prefix = '__t3zhCommandLabelsNative';
  if (source.includes(prefix)) throw Error('消息运行时已含有中文补丁');
  const catalog = prefix + 'Catalog', lookup = prefix + 'Lookup';
  const fallbackName = prefix + 'Fallback';
  const initialization = 'import ' + catalog + ' from ' + JSON.stringify(catalogImport) + ';\n' +
    'const ' + fallbackName + '=' + JSON.stringify(fallback) + ';\n' +
    'function ' + lookup + '(source,options={}){if(typeof source!=="string")return;try{const key=' + hash + '(source,{$format:"ICU",...options});' +
    'if(Object.hasOwn(' + fallbackName + ',key))return ' + fallbackName + '[key];' +
    'if(Object.hasOwn(' + catalog + ',key)&&typeof ' + catalog + '[key]==="string")return ' + catalog + '[key];}catch{return;}}\n';
  const edits = [{ start: 0, end: 0, replacement: initialization }];
  const add = (fn, code) => edits.push({ start: fn.body.start + 1, end: fn.body.start + 1, replacement: code });
  if (plain.length === 1) {
    const [fn] = plain, value = fn.params[0].name, options = fn.params[1].left.name;
    const decoders = fn.body.body.filter(n => n.type === 'VariableDeclaration').flatMap(n => n.declarations).filter(n =>
      n.init?.type === 'CallExpression' && n.init.callee.type === 'Identifier' && n.init.arguments.length === 1 && n.init.arguments[0].name === value);
    const result = fn.body.body.find(n => n.type === 'ReturnStatement')?.argument;
    const format = result?.consequent?.callee;
    if (decoders.length === 1 && result?.type === 'ConditionalExpression' && format?.type === 'Identifier' && format.name === result.alternate?.callee?.name) {
      const decode = decoders[0].init.callee.name;
      add(fn, 'const ' + prefix + 'Meta=' + decode + '(' + value + '),' + prefix + 'Options=typeof ' + prefix + 'Meta?.$_source==="string"?' + prefix + 'Meta:' + options + ',' + prefix + 'Source=typeof ' + prefix + 'Meta?.$_source==="string"?' + prefix + 'Meta.$_source:' + value + ',' + prefix + 'Text=' + lookup + '(' + prefix + 'Source,' + prefix + 'Options);if(' + prefix + 'Text!==undefined)return ' + format.name + '(' + prefix + 'Text,{...' + prefix + 'Options,$locale:"zh",$_fallback:' + prefix + 'Source});');
    }
  }
  if (react.length === 1) {
    const [fn] = react;
    const result = fn.body.body.find(n => n.type === 'ReturnStatement')?.argument;
    const format = result?.alternate?.callee;
    if (result?.type === 'ConditionalExpression' && format?.type === 'Identifier') {
      const fields = Object.fromEntries(fn.params[0].properties.filter(p => p.type === 'ObjectProperty').map(p => [p.key.name, p.value.name]));
      add(fn, 'const ' + prefix + 'Text=' + lookup + '(' + fields.source + ',' + fields.options + ');if(' + prefix + 'Text!==undefined)return ' + format.name + '(' + prefix + 'Text,{...' + fields.options + ',$locale:"zh",$_fallback:' + fields.source + '});');
    }
  }
  if (edits.length === 1) throw Error('原生消息函数结构不匹配，未定位格式化入口');
  const hashExport = ast.program.body.filter(n => n.type === 'ExportNamedDeclaration')
    .flatMap(n => n.specifiers)
    .find(n => n.local?.name === hash)?.exported;
  return { edits, hashExport: hashExport?.name ?? hashExport?.value };
}

// Reuse the app's JSX renderer and its hash function so interpolated elements
// and event handlers still come from the original React children.
function nativeRichTextEdits(source, runtimeImport, hashExport, catalogImport, fallback) {
  const ast = parser.parse(source, { sourceType: 'module' });
  const matches = [];
  const fields = node => Object.fromEntries(node.properties.filter(p => p.type === 'ObjectProperty' && !p.computed)
    .map(p => [p.key.name ?? p.key.value, p.value]));
  for (const fn of moduleFunctions(ast)) {
    const declarations = fn.body.body.filter(n => n.type === 'VariableDeclaration').flatMap(n => n.declarations);
    for (const { init } of declarations) {
      const render = init?.type === 'CallExpression' && init.arguments[0];
      if (render?.type !== 'ObjectExpression') continue;
      const { taggedSourceChildren, targetJsxChildren, locale, shouldTranslate, hash } = fields(render);
      if (![taggedSourceChildren, targetJsxChildren, locale, shouldTranslate].every(n => n?.type === 'Identifier') ||
          hash?.type !== 'MemberExpression' || hash.property.name !== '$_hash') continue;
      const target = declarations.find(n => n.id.name === targetJsxChildren.name)?.init;
      const request = target?.type === 'CallExpression' && target.arguments[0];
      if (request?.type !== 'ObjectExpression') continue;
      const { message, options, locale: requestLocale } = fields(request);
      if (message?.type === 'Identifier' && options?.name === hash.object.name && requestLocale?.name === locale.name) {
        matches.push({ render, message, options });
      }
    }
  }
  if (matches.length !== 1) throw Error('原生富文本渲染结构不匹配');
  const { render, message, options } = matches[0];
  const prefix = PATCH_MARKER + 'Rich';
  const initialization = 'import ' + prefix + 'Catalog from ' + JSON.stringify(catalogImport) + ';\n' +
    'import {' + JSON.stringify(hashExport) + ' as ' + prefix + 'Hash} from ' + JSON.stringify(runtimeImport) + ';\n' +
    'const ' + prefix + 'Fallback=' + JSON.stringify(fallback) + ';\n' +
    'function ' + prefix + '(props,source,options){try{const key=options.$_hash??' + prefix + 'Hash(source,options);' +
    'const target=Object.hasOwn(' + prefix + 'Fallback,key)?' + prefix + 'Fallback[key]:' + prefix + 'Catalog[key];' +
    'if(typeof target==="string"||Array.isArray(target))return {...props,targetJsxChildren:target,locale:"zh",shouldTranslate:true};' +
    '}catch{}return props;}\n';
  return [
    { start: 0, end: 0, replacement: initialization },
    { start: render.start, end: render.start, replacement: prefix + '(' },
    { start: render.end, end: render.end, replacement: ',' + message.name + ',' + options.name + ')' },
  ];
}

export function candidates(source, literalAllowList = [], displayMaps = [], { localeCatalog = false } = {}) {
  const ast = parser.parse(source, { sourceType: 'module' });
  const result = [];
  const approved = new Set(literalAllowList);
  const catalogStrings = localeCatalog ? new Set(catalogNodes(ast).values()) : new Set();
  // Display maps are matched by exact content so they survive bundle offsets changing between versions.
  const approvedMaps = new Set(displayMaps.map(entries => JSON.stringify(entries)));
  const mapSizes = new Set(displayMaps.map(entries => entries.length));
  function visit(node, eligible = false) {
    if (!node || typeof node !== 'object') return;
    if (node.type === 'TaggedTemplateExpression') return;
    if (node.type === 'ObjectExpression' && mapSizes.has(node.properties.length)) {
      const strings = node.properties.map(p => [p.key?.name ?? p.key?.value, p.value?.type === 'StringLiteral' ? p.value.value : p.value?.type === 'TemplateLiteral' && !p.value.expressions.length ? p.value.quasis[0].value.cooked : null]);
      if (approvedMaps.has(JSON.stringify(strings))) {
        for (const p of node.properties) visit(p.value, true);
        return;
      }
    }
    if (node.type === 'StringLiteral' || node.type === 'TemplateLiteral') {
      const dynamic = node.type === 'TemplateLiteral' && node.expressions.length > 0;
      const value = node.type === 'StringLiteral' ? node.value : node.quasis.map((q, i) => (q.value.cooked ?? q.value.raw) + (i < node.expressions.length ? '${' + i + '}' : '')).join('');
      if ((eligible || approved.has(value) || catalogStrings.has(node)) && value && /[A-Za-z]/.test(value)) {
        result.push({ start: node.start, end: node.end, value, ...(dynamic ? { expressions: node.expressions.map(e => source.slice(e.start, e.end)) } : {}) });
      }
      return;
    }
    if (node.type === 'ObjectProperty') {
      const key = node.key.name ?? node.key.value;
      visit(node.value, !node.computed && (uiKeys.has(key) || (typeof key === 'string' && key.startsWith('/settings/'))));
      return;
    }
    // Only follow display branches, never tests, calls, functions, or object keys.
    if (eligible && node.type === 'ConditionalExpression') {
      visit(node.consequent, true); visit(node.alternate, true); return;
    }
    if (eligible && node.type === 'ArrayExpression') {
      for (const child of node.elements) visit(child, true);
      return;
    }
    if (eligible && node.type === 'LogicalExpression') {
      visit(node.right, true); return;
    }
    for (const [key, value] of Object.entries(node)) {
      if (['loc', 'extra', 'comments', 'tokens'].includes(key)) continue;
      if (Array.isArray(value)) for (const child of value) visit(child, false);
      else if (value && typeof value === 'object') visit(value, false);
    }
  }
  visit(ast);
  return result;
}
// Chunk file names carry a content hash (e.g. "SettingsPanels-BNss_vkZ.js"); rules are keyed by the stable part.
export const chunkBase = file => file.split('/').pop().replace(/-[A-Za-z0-9_-]{8}\.js$/, '');
export function translate(source, dictionary, literalAllowList = [], displayMaps = [], formatter = null, options = {}) {
  const edits = candidates(source, literalAllowList, displayMaps, options).filter(e => Object.hasOwn(dictionary, e.value));
  if (options.nativeEdits) edits.push(...options.nativeEdits);
  if (formatter) {
    const ast = parser.parse(source, { sourceType: 'module' });
    const targets = ast.program.body.filter(n => n.type === 'FunctionDeclaration' && n.id?.name === formatter.functionName);
    if (targets.length !== 1 || targets[0].params.length !== 1 || targets[0].params[0].name !== formatter.argument) throw Error('显示名称函数不匹配');
    const pos = targets[0].body.start + 1;
    const prefix = 'const ' + PATCH_MARKER + '=' + JSON.stringify(formatter.labels) + ';if(Object.prototype.hasOwnProperty.call(' + PATCH_MARKER + ',' + formatter.argument + '))return ' + PATCH_MARKER + '[' + formatter.argument + '];';
    edits.push({ start: pos, end: pos, replacement: prefix });
  }
  let output = source;
  for (const e of edits.slice().sort((a, b) => b.start - a.start)) {
    let replacement = e.replacement ?? JSON.stringify(dictionary[e.value]);
    if (e.expressions) {
      const pieces = dictionary[e.value].split(/\$\{(\d+)\}/g);
      const slots = pieces.filter((_, i) => i % 2 === 1).map(Number);
      if (slots.length !== e.expressions.length || slots.some((s, i) => s !== i)) throw Error('动态翻译必须保留插值及其求值顺序：' + e.value);
      replacement = '`' + pieces.map((s, i) => i % 2 ? '${' + e.expressions[Number(s)] + '}' : s.replaceAll('\\', '\\\\').replaceAll('`', '\\`').replaceAll('${', '\\${')).join('') + '`';
    }
    output = output.slice(0, e.start) + replacement + output.slice(e.end);
  }
  if (edits.length) parser.parse(output, { sourceType: 'module' });
  return { output, edits };
}

// Locate the command-label function by its content instead of its minified name.
export function findFormatter(source, marker) {
  const ast = parser.parse(source, { sourceType: 'module' });
  const found = ast.program.body.filter(n => n.type === 'FunctionDeclaration' && n.params.length === 1 && n.params[0].type === 'Identifier'
    && source.slice(n.start, n.end).includes(n.params[0].name + '===`' + marker + '`'));
  return found.length === 1 ? { functionName: found[0].id.name, argument: found[0].params[0].name } : null;
}

export const isClientAsset = ({ path, entry }) => path.startsWith('apps/server/dist/client/assets/') && path.endsWith('.js') && !entry.unpacked && !entry.link;

// Derive exact settings phrases from the desktop build's own locale catalogs.
export function settingsCatalog(buffer) {
  const a = archive(buffer);
  const clients = a.entries.filter(isClientAsset);
  const english = clients.find(item => chunkBase(item.path) === 'en');
  if (!english) return {};
  const chinese = clients.find(item => path.dirname(item.path) === path.dirname(english.path) &&
    ['zh', 'zh-CN', 'zh-Hans'].includes(chunkBase(item.path)));
  if (!chinese) return {};
  const parse = item => {
    const ast = parser.parse(a.read(item.path).toString('utf8'), { sourceType: 'module' });
    const full = catalogNodes(ast);
    return full.size ? full : catalogNodes(ast, { namedExports: true });
  };
  const targets = parse(chinese);
  const matches = new Map();
  for (const [key, node] of parse(english)) {
    const target = targets.get(key);
    if (!isCatalogString(node) || !isCatalogString(target)) continue;
    const source = catalogText(node)?.trim(), translation = catalogText(target)?.trim();
    if (!source || !translation || !/[A-Za-z]/.test(source) || /[{}]/.test(source + translation)) continue;
    if (!matches.has(source)) matches.set(source, new Set());
    matches.get(source).add(translation);
  }
  return Object.fromEntries([...matches].flatMap(([source, translations]) => {
    const [translation] = translations;
    return translations.size === 1 && source !== translation ? [[source, translation]] : [];
  }));
}

// Translate every frontend chunk of any T3 Code build. Unknown text stays English;
// a chunk that cannot be processed is left untouched and reported in `skipped`.
export function localizeArchive(buffer, rules) {
  const { dict, literalOverrides, displayMaps, formatters, contextTranslations, enhanceScript } = rules;
  const a = archive(buffer), replacements = new Map(), skipped = [];
  let count = 0, nativeMessageCount = 0, nativeRichTextCount = 0, dashboardInjected = false;
  const clients = a.entries.filter(isClientAsset);
  const nativeWarnings = [], nativeEdits = new Map(), nativeCovered = new Map();
  const catalogItems = clients.filter(item => ['zh', 'zh-CN', 'zh-Hans'].includes(chunkBase(item.path)));
  const reportNative = (item, error) => nativeWarnings.push({ path: item.path, reason: error.message });
  for (const chinese of catalogItems) {
    const directory = path.dirname(chinese.path);
    const siblings = clients.filter(item => path.dirname(item.path) === directory);
    const catalogImport = './' + path.basename(chinese.path);
    const parseCatalog = item => catalogNodes(parser.parse(a.read(item.path).toString('utf8'), { sourceType: 'module' }));
    let zh;
    try { zh = parseCatalog(chinese); }
    catch (error) { reportNative(chinese, error); continue; }
    if (!zh.size) continue;

    const english = siblings.find(item => chunkBase(item.path) === 'en');
    const fallback = {}, covered = new Set();
    const contextual = contextTranslations.en ?? {};
    if (english) {
      try {
        for (const [key, node] of parseCatalog(english)) {
          if (!isCatalogString(node)) continue;
          const source = catalogText(node), target = zh.get(key);
          const translation = Object.hasOwn(contextual, source) ? contextual[source] : Object.hasOwn(dict, source) ? dict[source] : undefined;
          if (typeof translation === 'string' && translation && !/[{}]/.test(translation) && !/[{}]/.test(source) &&
              (!target || isCatalogString(target) && catalogText(target) === source)) fallback[key] = translation;
          if (Object.hasOwn(fallback, key) || isCatalogString(target) && catalogText(target) !== source) covered.add(node.start);
        }
      } catch (error) { reportNative(english, error); }
    }

    const messages = siblings.find(item => chunkBase(item.path) === 'messages');
    const runtimeCandidates = messages ? [messages] : siblings.filter(item => {
      const source = a.read(item.path);
      return source.includes('lookupTranslation') && (source.includes('$_tree') && source.includes('$_formats') ||
        source.includes('$_source') && source.includes('sourceLocale'));
    });
    const runtimes = [];
    for (const item of runtimeCandidates) {
      try { runtimes.push({ item, ...nativeRuntime(a.read(item.path).toString('utf8'), catalogImport, fallback) }); }
      catch (error) { if (item === messages) reportNative(item, error); }
    }
    if (runtimes.length !== 1) continue;
    const [{ item, edits, hashExport, messageTrees }] = runtimes;
    const stringCount = (messageTrees ? zh.size : [...zh.values()].filter(isCatalogString).length) +
      Object.keys(fallback).filter(key => !zh.has(key)).length;
    nativeEdits.set(item.path, { edits, stringCount, english, covered });

    const richCount = [...zh.values()].filter(node => node.type === 'ArrayExpression').length;
    if (!hashExport) continue;
    const runtimeImport = './' + path.basename(item.path);
    for (const candidate of siblings) {
      const source = a.read(candidate.path);
      if (!source.includes(runtimeImport) || !source.includes('targetJsxChildren') || !source.includes('shouldTranslate')) continue;
      try {
        const edits = nativeRichTextEdits(source.toString('utf8'), runtimeImport, hashExport, catalogImport, fallback);
        nativeEdits.set(candidate.path, { edits, richCount });
      } catch (error) { reportNative(candidate, error); }
    }
  }
  for (const item of clients) {
    const base = chunkBase(item.path);
    try {
      const source = a.read(item.path).toString('utf8');
      // Command helpers moved from KeybindingsSettings.logic to settingsSearch
      // in 0.1.10. Require a unique content match rather than a chunk name.
      const matches = Object.values(formatters).flatMap(spec => {
        if (!source.includes('`' + spec.marker + '`')) return [];
        const located = findFormatter(source, spec.marker);
        return located ? [{ ...located, labels: spec.labels }] : [];
      });
      if (matches.length > 1) throw Error('显示名称函数存在多个匹配规则');
      const native = nativeEdits.get(item.path);
      const applyEdits = edits => translate(source, { ...dict, ...contextTranslations[base] }, literalOverrides[base] || [],
        displayMaps[base] || [], matches[0] || null, { localeCatalog: base === 'en', nativeEdits: edits });
      let t;
      try { t = applyEdits(native?.edits); }
      catch (error) {
        if (!native) throw error;
        reportNative(item, error);
        t = applyEdits();
      }
      if (native && t.edits.includes(native.edits[0])) {
        nativeMessageCount += native.stringCount ?? 0;
        nativeRichTextCount = Math.max(nativeRichTextCount, native.richCount ?? 0);
        if (native.english) nativeCovered.set(native.english.path, native.covered);
      }
      if (t.edits.length) {
        replacements.set(item.path, Buffer.from(t.output));
        count += t.edits.length;
      }
    } catch (error) {
      skipped.push({ path: item.path, reason: error.message });
    }
  }
  if (enhanceScript) {
    let entryPath = null;
    const htmlEntry = a.entries.find(item => item.path === 'apps/server/dist/client/index.html' && !item.entry.unpacked && !item.entry.link);
    if (htmlEntry) {
      const html = a.read(htmlEntry.path).toString('utf8');
      const match = html.match(/src=["']\/?assets\/(index-[A-Za-z0-9_-]+\.js)["']/);
      if (match) {
        const candidate = 'apps/server/dist/client/assets/' + match[1];
        if (clients.some(item => item.path === candidate)) entryPath = candidate;
      }
    }
    if (!entryPath) {
      const indexAssets = clients.filter(item => /\/index-[A-Za-z0-9_-]+\.js$/.test(item.path));
      if (indexAssets.length === 1) entryPath = indexAssets[0].path;
    }
    if (entryPath) {
      const current = (replacements.get(entryPath) ?? a.read(entryPath)).toString('utf8');
      const markerName = PATCH_MARKER + 'Enhance';
      if (!current.includes(markerName)) {
        const snippet = `\n;(function ${markerName}(){const boot=()=>{try{${enhanceScript}}catch{}};if(document.body)boot();else document.addEventListener("DOMContentLoaded",boot,{once:true});})();\n`;
        const mapIndex = current.lastIndexOf('\n//# sourceMappingURL=');
        const updated = mapIndex >= 0
          ? current.slice(0, mapIndex) + snippet + current.slice(mapIndex)
          : current + snippet;
        parser.parse(updated, { sourceType: 'module' });
        replacements.set(entryPath, Buffer.from(updated));
        dashboardInjected = true;
      }
    }
  }
  const stats = { fileCount: replacements.size, count, skipped, nativeWarnings, nativeMessageCount, nativeRichTextCount, nativeCovered, dashboardInjected };
  if (!replacements.size) return { patched: null, ...stats };
  const patched = rebuild(buffer, replacements), verified = archive(patched);
  // Every other packed resource must be byte-for-byte identical.
  for (const { path, entry } of a.entries) {
    if (entry.unpacked || entry.link) continue;
    const expected = replacements.get(path) ?? a.read(path);
    if (!verified.read(path).equals(expected)) throw Error('重建资源校验失败：' + path);
  }
  return { patched, ...stats };
}

export const PATCH_MARKER = '__t3zhCommandLabels';
