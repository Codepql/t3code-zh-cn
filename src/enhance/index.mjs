import { spawn } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { setTimeout as delay } from 'node:timers/promises';
import path from 'node:path';
import { appExecutable, detectInstallDir, resourcesDir } from '../core/platform.mjs';
import { archive, settingsCatalog } from '../core/lib.mjs';
import { mountOverlay } from './overlay.mjs';
import { readSessionUsage } from './session-data.mjs';
import { mountSessionDashboard } from './session-view.mjs';
import { readCompletedTurn, readReplyUsage, readTurnHistory } from './turn-data.mjs';
import { mountReplyUsage } from './turn-view.mjs';
import { readAgentActivity } from './agent-data.mjs';
import { createTaskBoard, readTaskRows } from './task-data.mjs';
import { aggregateInsights, createInsightsBoard, readUsageSummary } from './insights-data.mjs';
import { providerSettingsText } from './provider-text.mjs';

const overlayKey = 't3code-enhance-overlay';

function openSocket(url) {
  const socket = new WebSocket(url);
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => { socket.close(); reject(Error('连接桌面窗口超时')); }, 3000);
    socket.addEventListener('open', () => { clearTimeout(timer); resolve(socket); }, { once: true });
    socket.addEventListener('error', () => { clearTimeout(timer); reject(Error('无法连接桌面窗口')); }, { once: true });
  });
}

let requestId = 0;
function evaluate(socket, expression) {
  const id = ++requestId;
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => finish(Error('桌面窗口响应超时')), 3000);
    const onMessage = event => {
      const response = JSON.parse(event.data);
      if (response.id !== id) return;
      const result = response.result;
      if (response.error || result?.exceptionDetails) finish(Error('状态条挂载失败'));
      else finish(null, result?.result?.value);
    };
    function finish(error, value) {
      clearTimeout(timer);
      socket.removeEventListener('message', onMessage);
      if (error) reject(error);
      else resolve(value);
    }
    socket.addEventListener('message', onMessage);
    try { socket.send(JSON.stringify({ id, method: 'Runtime.evaluate', params: { expression, returnByValue: true } })); }
    catch (error) { finish(error); }
  });
}

export function buildEnhanceExpression(resources, dictionary) {
  let nativeSettings = {};
  let taskAssets = null;
  let knownUsageBuild = false;
  if (resources) {
    try {
      nativeSettings = settingsCatalog(resources);
      const packed = archive(resources);
      const clientAssets = packed.entries.filter(entry =>
        entry.path.startsWith('apps/server/dist/client/assets/') && entry.path.endsWith('.js') && !entry.entry.unpacked && !entry.entry.link);
      const discovered = new Set();
      for (const entry of clientAssets) {
        const source = packed.read(entry.path);
        if (/\/ThreadRouteView-[A-Za-z0-9_-]+\.js$/.test(entry.path) ||
            (source.includes('activeThreadId:') && source.includes('usage:{providerInstanceId:') &&
             source.includes('contextWindow:'))) knownUsageBuild = true;
        if ((source.includes('scheduledTasksLive') && source.includes('workflowsLive')) ||
            source.includes('~effect/reactivity/AtomRegistry')) {
          discovered.add('/assets/' + path.posix.basename(entry.path));
        }
      }
      if (discovered.size) taskAssets = [...discovered];
    } catch {
      console.warn('无法读取当前版本的官方中文目录，将使用内置词典。');
    }
  }
  const mountViews = `(readUsage, translation) => {
    const assets = ${JSON.stringify(taskAssets)};
    let sharedClient;
    const loadClient = () => sharedClient ??= (async () => {
      const modules = await Promise.all(assets.map(asset => import(asset)));
      const values = modules.flatMap(mod => Object.values(mod));
      const registry = values.find(value => value && typeof value === 'object' &&
        typeof value.subscribe === 'function' && typeof value.get === 'function' && typeof value.mount === 'function');
      const queries = values.find(value => value && typeof value === 'object' &&
        typeof value.scheduledTasksLive === 'function' && typeof value.workflowsLive === 'function');
      if (!registry || !queries) throw Error('未找到任务数据模块');
      return { registry, queries };
    })();
    const taskBoard = assets ? (${createTaskBoard})(loadClient, (${readTaskRows})) : null;
    const insightsBoard = assets ? (${createInsightsBoard})(loadClient, (${readUsageSummary})) : null;
    const disposeDashboard = (${mountSessionDashboard})(readUsage, (${readAgentActivity}), taskBoard, translation, ${knownUsageBuild}, insightsBoard, (${aggregateInsights}));
    const disposeReplies = (${mountReplyUsage})(element => (${readReplyUsage})(element, (${readCompletedTurn})));
    return () => { disposeReplies(); disposeDashboard(); };
  }`;
  const readUsage = `(form, history) => (${readSessionUsage})(form, history
    ? (rows, threadId) => (${readTurnHistory})(rows, threadId, (${readCompletedTurn}))
    : undefined)`;
  return `(${mountOverlay})(${JSON.stringify(dictionary)},${JSON.stringify(nativeSettings)},(${mountViews}),(${readUsage}),(${providerSettingsText}))`;
}

export async function launchEnhance(explicitInstallDir) {
  if (typeof WebSocket !== 'function') throw Error('桌面增强需要 Node.js 22 或更新版本。');
  const installDir = detectInstallDir(explicitInstallDir);
  if (!installDir) throw Error('未找到 T3 Code，请使用 --install-dir 指定安装目录。');
  const dictionary = JSON.parse(await readFile(new URL('../../data/zh-CN.json', import.meta.url), 'utf8'));
  let resources = null;
  try { resources = await readFile(path.join(resourcesDir(installDir), 'server.asar')); } catch { /* fallback */ }
  const isMounted = `window[${JSON.stringify(overlayKey)}]?.isConnected() === true`;
  const mount = buildEnhanceExpression(resources, dictionary);
  const app = spawn(appExecutable(installDir), ['--remote-debugging-address=127.0.0.1', '--remote-debugging-port=0'], {
    stdio: ['ignore', 'ignore', 'pipe'],
  });
  let port, output = '', failure, closed = false, stopping = false;
  app.on('error', error => { failure = error; });
  app.on('exit', () => { closed = true; });
  app.stderr.setEncoding('utf8').on('data', chunk => {
    if (port) return;
    output = (output + chunk).slice(-2048);
    port = output.match(/DevTools listening on ws:\/\/127\.0\.0\.1:(\d+)\/devtools\/browser\/[\da-f-]+/i)?.[1];
  });
  const stop = () => { stopping = true; };
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
  let socket, connectedTarget, announced = false;
  const startupDeadline = Date.now() + 30000;
  try {
    console.log('正在启动 T3 Code 桌面增强…');
    while (!stopping && !closed && !failure) {
      if (port) {
        try {
          const response = await fetch(`http://127.0.0.1:${port}/json/list`, { signal: AbortSignal.timeout(2000), redirect: 'error' });
          const pages = await response.json();
          const target = pages.find(page => page.type === 'page' && /^t3code:\/\/app(?:\/|$)/.test(page.url));
          if (target && /^[a-z\d]+$/i.test(target.id)) {
            const url = `ws://127.0.0.1:${port}/devtools/page/${target.id}`;
            if (target.id !== connectedTarget || socket?.readyState !== WebSocket.OPEN) {
              socket?.close();
              socket = await openSocket(url);
              connectedTarget = target.id;
            }
            const mounted = await evaluate(socket, isMounted) || await evaluate(socket, mount);
            if (mounted && !announced) {
              console.log('状态条已挂载。按 Ctrl+C 可移除状态条并撤销运行时汉化。');
              announced = true;
            }
          }
        } catch {
          socket?.close();
          socket = undefined;
        }
      }
      if (!announced && Date.now() > startupDeadline) throw Error('未找到可挂载的 T3 Code 主窗口。请完全退出桌面应用后重试。');
      await delay(announced ? 1000 : 300);
    }
    if (failure) throw failure;
    if (!announced && !stopping) throw Error('T3 Code 在挂载前退出。请完全退出已运行的桌面应用后重试。');
  } finally {
    process.off('SIGINT', stop);
    process.off('SIGTERM', stop);
    if (socket?.readyState === WebSocket.OPEN) {
      await evaluate(socket, `location.protocol === 't3code:' && location.host === 'app' && window[${JSON.stringify(overlayKey)}]?.dispose()`).catch(() => {});
    }
    socket?.close();
    app.stderr.destroy();
    app.unref();
  }
}
