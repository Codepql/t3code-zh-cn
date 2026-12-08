// Runs in the desktop renderer. Only the adapter supplies data to this view.
export function mountSessionDashboard(readUsage, readActivity, taskBoard, translation, knownUsageBuild = true) {
  const composerSelector = '[data-chat-composer-form="true"]';
  const controlsSelector = '[data-chat-composer-resting-controls], [data-chat-composer-footer-controls]';
  const compact = new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 });
  const integer = new Intl.NumberFormat('zh-CN');
  const percent = new Intl.NumberFormat('zh-CN', { style: 'percent', maximumFractionDigits: 1 });
  const format = (formatter, value) => value == null ? '未上报' : formatter.format(value);
  const make = (tag, text, className) => {
    const element = document.createElement(tag);
    if (text) element.textContent = text;
    if (className) element.className = className;
    return element;
  };
  const shapes = {
    context: 'M4 12a8 8 0 1 1 16 0 8 8 0 0 1-16 0m8-5v5l3 2',
    tokens: 'M5 7.5 12 4l7 3.5-7 3.5-7-3.5Zm0 4.5 7 3.5 7-3.5m-14 4.5 7 3.5 7-3.5',
    cache: 'M5 12a7 7 0 0 1 12-5l2 2m0-4v4h-4m4 3a7 7 0 0 1-12 5l-2-2m0 4v-4h4',
    quota: 'M4 13a8 8 0 1 1 16 0v3H4v-3Zm8 0 4-4',
    dashboard: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z',
    close: 'm6 6 12 12M6 18 18 6',
    next: 'm9 6 6 6-6 6',
  };
  function icon(name) {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg'), path = document.createElementNS(ns, 'path');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('aria-hidden', 'true');
    path.setAttribute('d', shapes[name]);
    svg.append(path);
    return svg;
  }
  const style = `
    :host { --enhance-text: var(--foreground, CanvasText); --enhance-muted: var(--muted-foreground, GrayText);
      --enhance-fill: color-mix(in srgb, var(--enhance-text) 5%, transparent);
      --enhance-border: color-mix(in srgb, var(--enhance-text) 13%, transparent);
      --enhance-accent: light-dark(#245db5,#91bbff);
      color: var(--enhance-text); font: 12px/1.45 system-ui, sans-serif; }
    button { font: inherit; color: inherit; cursor: pointer; }
    button:focus-visible, a:focus-visible { outline: 2px solid var(--enhance-accent); outline-offset: 2px; }
    svg { width: 14px; height: 14px; flex: none; stroke: currentColor; stroke-width: 1.65; fill: none;
      stroke-linecap: round; stroke-linejoin: round; }
    .entry { display: inline-flex; align-items: center; justify-content: center; gap: 6px; min-width: 0;
      max-width: 100%; min-height: 27px; box-sizing: border-box; padding: 3px 8px; border: 1px solid transparent;
      border-radius: 7px; background: transparent; font-variant-numeric: tabular-nums; }
    .sidebar { display: flex; justify-content: flex-start; width: calc(100% - 12px); margin: 4px 6px 6px;
      padding: 5px 8px; min-height: 31px; text-align: start; color: var(--enhance-muted); }
    .sidebar .name { flex: 1; color: var(--enhance-text); }
    .counter { border-radius: 5px; background: var(--enhance-fill); padding: 0 5px; font-size: 10px; }
    .counter.urgent { color: light-dark(#855318,#ffd197); }
    .summary { padding: 2px 5px; min-height: 25px; gap: 3px; white-space: nowrap; color: var(--enhance-muted); }
    .summary[aria-expanded="true"], .sidebar[aria-expanded="true"] { background: var(--enhance-fill); }
    .metric { display: inline-flex; align-items: center; gap: 4px; padding: 2px 4px; border-radius: 4px;
      color: var(--enhance-muted); }
    .metric b { color: var(--enhance-text); font-weight: 550; font-size: 11px; }
    .metric small { font-size: 10px; line-height: 1; }
    .metric[data-kind="quota"] svg, .metric[data-kind="context"] svg { color: var(--enhance-accent); }
    .metric[data-tone="urgent"] b { color: light-dark(#a13c2a,#ff9e8f); }
    :host([data-density="compact"]) .metric[data-kind="cache"]:not(:first-child) { display: none; }
    :host([data-density="narrow"]) .summary > svg:last-child { display: none; }
    :host([data-density="narrow"]) .metric[data-kind="dashboard"] b { display: none; }
    @media (hover: hover) { .entry:hover { background: var(--enhance-fill); color: var(--enhance-text); } }
    @media (forced-colors: active) { .entry { border-color: ButtonText; } }
  `;
  function entry(label, className) {
    const host = make('div');
    host.style.flex = '0 0 auto';
    const root = host.attachShadow({ mode: 'open' });
    const button = make('button', label, className);
    button.type = 'button';
    button.setAttribute('aria-haspopup', 'dialog');
    button.setAttribute('aria-expanded', 'false');
    root.append(make('style', style), button);
    button.addEventListener('click', () => toggle(button));
    return { host, button };
  }
  const inline = entry('会话用量', 'entry summary');
  inline.host.id = 't3code-enhance-session-usage';
  const sidebar = entry('增强仪表盘', 'entry sidebar');
  sidebar.host.id = 't3code-enhance-dashboard-entry';
  const panelHost = make('div');
  panelHost.id = 't3code-enhance-dashboard-panel';
  panelHost.style.cssText = 'position:fixed;z-index:2147483647';
  panelHost.hidden = true;
  const dockWidth = 'clamp(300px, 28vw, 410px)';
  const dockRules = make('style', `
    body:has(> #t3code-enhance-dashboard-panel[data-docked="true"]:not([hidden])) > #root {
      inline-size: calc(100% - ${dockWidth}); max-inline-size: calc(100% - ${dockWidth});
    }
  `);
  const root = panelHost.attachShadow({ mode: 'open' });
  const panel = make('section', '', 'panel');
  panel.setAttribute('role', 'dialog');
  panel.setAttribute('aria-label', '增强仪表盘');
  panel.tabIndex = -1;
  const heading = make('header');
  const title = make('strong', '增强仪表盘');
  const headerTitle = make('div', '', 'heading-title');
  headerTitle.append(icon('dashboard'), title);
  const headerActions = make('div', '', 'heading-actions');
  const language = make('button', '汉化', 'entry language');
  language.type = 'button';
  language.hidden = !translation;
  language.setAttribute('aria-label', '界面汉化');
  const close = make('button', '关闭', 'entry close');
  close.replaceChildren(icon('close'), make('span', '关闭', 'sr-only'));
  close.setAttribute('aria-label', '关闭');
  close.type = 'button';
  headerActions.append(language, close);
  heading.append(headerTitle, headerActions);
  const content = make('div', '', 'content');
  const views = make('div', '', 'views');
  views.setAttribute('role', 'group');
  views.setAttribute('aria-label', '仪表盘视图');
  const overviewButton = make('button', '当前用量', 'entry');
  const historyButton = make('button', '轮次历史', 'entry');
  const activityButton = make('button', 'Agent 运行', 'entry');
  const tasksButton = make('button', '任务看板', 'entry');
  overviewButton.type = historyButton.type = activityButton.type = tasksButton.type = 'button';
  views.append(overviewButton, historyButton, activityButton, tasksButton);
  const footer = make('footer');
  const official = make('button', '官方用量', 'entry official');
  official.type = 'button';
  official.hidden = true;
  const expand = make('button', '打开仪表盘', 'entry expand');
  expand.type = 'button';
  expand.append(icon('next'));
  footer.append(official, expand);
  panel.append(heading, views, content, footer);
  root.append(make('style', style + `
    .panel { box-sizing: border-box; width: min(456px, calc(100vw - 24px)); max-height: calc(100dvh - 24px);
      display: flex; flex-direction: column; overflow: hidden; border-radius: 15px;
      color: var(--enhance-text); background: var(--popover, var(--background, Canvas));
      border: 1px solid var(--enhance-border);
      box-shadow: 0 18px 46px oklch(0 0 0 / .15), 0 3px 9px oklch(0 0 0 / .08); }
    .panel[data-mode="quick"] { width: min(352px, calc(100vw - 24px)); }
    :host([data-docked="true"]) .panel { width: ${dockWidth}; height: calc(100dvh - 40px); max-height: none;
      border-block-end: 0; border-inline-end: 0; border-radius: 12px 0 0 0;
      box-shadow: -8px 0 24px oklch(0 0 0 / .07); }
    :host([data-docked="true"]) .content { flex: 1; }
    .panel:focus { outline: none; }
    header { display: flex; align-items: center; justify-content: space-between; gap: 8px;
      padding: 12px 14px 9px; }
    .heading-title, .heading-actions { display: flex; align-items: center; gap: 7px; }
    .heading-title svg { color: var(--enhance-accent); }
    .heading-actions .close { padding: 4px; color: var(--enhance-muted); }
    .language { border-color: var(--enhance-border); color: var(--enhance-muted); }
    .language[aria-pressed="true"] { color: var(--enhance-accent); background: var(--enhance-fill); }
    .sr-only { position: absolute; width: 1px; height: 1px; padding: 0; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
    [hidden] { display: none !important; }
    strong { font-size: 14px; font-weight: 650; }
    h3 { margin: 15px 0 6px; font-size: 12px; }
    p { margin: 5px 0 0; color: var(--enhance-muted); }
    .content { min-height: 0; overflow-y: auto; overscroll-behavior: contain; padding: 2px 14px 13px; }
    footer { display: flex; align-items: center; justify-content: space-between; gap: 4px; padding: 7px 10px;
      border-top: 1px solid var(--enhance-border); }
    .official { color: var(--enhance-muted); }
    .expand { margin-inline-start: auto; color: var(--enhance-accent); }
    dl { display: grid; grid-template-columns: minmax(0,1fr) minmax(0, max-content); gap: 6px 10px; margin: 6px 0; }
    dt { color: var(--enhance-muted); }
    dd { margin: 0; text-align: end; font-variant-numeric: tabular-nums; overflow-wrap: anywhere; }
    .views { display: flex; flex-wrap: wrap; gap: 3px; margin: 0 14px 11px; padding: 3px; border-radius: 10px;
      background: var(--enhance-fill); }
    .views .entry { flex: 1; color: var(--enhance-muted); white-space: nowrap; padding-inline: 6px; }
    .views [aria-pressed="true"] { background: var(--popover, var(--background, Canvas)); border-color: var(--enhance-border);
      color: var(--enhance-text); font-weight: 600; }
    .content .views { margin-inline: 0; background: transparent; }
    .panel[data-mode="quick"] > .views, .panel[data-mode="quick"] .language,
    .panel:not([data-mode="quick"]) .expand { display: none; }
    .model { margin: 0 0 5px; overflow-wrap: anywhere; }
    .usage-summary { display: grid; grid-template-columns: repeat(auto-fit, minmax(84px, 1fr)); gap: 5px; margin: 5px 0 0; }
    .usage-tile { padding: 7px 8px; background: var(--enhance-fill); border-radius: 8px; min-width: 0; }
    .usage-tile span { display: inline-flex; align-items: center; gap: 4px; color: var(--enhance-muted); font-size: 11px; }
    .usage-tile strong { display: block; margin-top: 2px; font-variant-numeric: tabular-nums; }
    .meter { height: 4px; border-radius: 3px; background: var(--enhance-fill); overflow: hidden; margin-top: 4px; }
    .meter > span { display: block; height: 100%; border-radius: inherit; background: var(--enhance-accent); }
    .quota + .quota { margin-top: 8px; }
    .quota-line { display: flex; justify-content: space-between; align-items: baseline; gap: 8px; color: var(--enhance-muted); }
    .quota-line b { color: var(--enhance-text); font-variant-numeric: tabular-nums; }
    .chart { height: 64px; display: flex; align-items: flex-end; gap: 3px; margin-block: 10px 6px; }
    .column { height: 100%; display: flex; flex: 1; flex-direction: column-reverse; justify-content: flex-start; }
    .input { background: #4d86d9; }
    .output { background: #9880dc; }
    .chart-key { display: inline-block; width: 8px; height: 8px; border-radius: 2px; margin-inline: 4px; }
    table { width: 100%; border-collapse: collapse; margin-block: 9px; font-variant-numeric: tabular-nums; font-size: 11px; }
    th, td { text-align: right; padding: 4px 3px; border-bottom: 1px solid color-mix(in srgb, currentColor 15%, transparent); }
    th:first-child, td:first-child { text-align: left; }
    .agent-list { list-style: none; padding: 0; margin: 0; }
    .agent-list li { display: flex; align-items: baseline; justify-content: space-between; gap: 8px; padding: 5px 0;
      border-bottom: 1px solid color-mix(in srgb, currentColor 15%, transparent); }
    .agent-list a { color: inherit; min-width: 0; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
    .agent-list span { white-space: nowrap; }
    .task-list { display: grid; gap: 5px; }
    .task-row { padding: 5px 0; border-bottom: 1px solid color-mix(in srgb, currentColor 15%, transparent); }
    .task-row p { font-size: 11px; color: var(--muted-foreground, GrayText); }
  `), panel);

  let trigger, activeForm, data, activity, tasks = [], rendered, scrollKey, chromeKey, sidebarKey, mode = 'full', view = 'overview', fullView = 'overview';
  let docked = false, density = 'normal';
  function syncDock() {
    docked = Boolean(trigger) && mode === 'full' && innerWidth >= 1100 && Boolean(document.querySelector('body > #root'));
    panelHost.dataset.docked = String(docked);
  }
  function dismiss(restoreFocus = false) {
    panelHost.hidden = true;
    trigger?.setAttribute('aria-expanded', 'false');
    if (restoreFocus) trigger?.focus();
    trigger = undefined;
    syncDock();
    if (view === 'tasks') taskBoard?.setEnvironments([]);
  }
  function position() {
    if (!trigger) return;
    if (docked) {
      panelHost.style.left = '';
      panelHost.style.insetInlineEnd = '0';
      panelHost.style.top = '40px';
      return;
    }
    panelHost.style.insetInlineEnd = '';
    const rect = trigger.getBoundingClientRect();
    const width = panelHost.offsetWidth, height = panelHost.offsetHeight;
    const anchor = mode === 'quick' ? rect.right - width : trigger === sidebar.button ? rect.right + 8 : rect.left;
    panelHost.style.left = Math.max(12, Math.min(anchor, innerWidth - width - 12)) + 'px';
    const top = rect.top >= height + 20 ? rect.top - height - 8 : rect.bottom + 8;
    panelHost.style.top = Math.max(12, Math.min(trigger === sidebar.button ? rect.top : top, innerHeight - height - 12)) + 'px';
  }
  function toggle(button) {
    if (trigger === button) return dismiss(true);
    dismiss();
    trigger = button;
    mode = button === inline.button ? 'quick' : 'full';
    view = mode === 'quick' ? 'overview' : fullView;
    syncDock();
    trigger.setAttribute('aria-expanded', 'true');
    panelHost.hidden = false;
    update();
    position();
    panel.focus({ preventScroll: true });
  }
  const onPointer = event => {
    const nodes = event.composedPath();
    if (trigger && !docked && !nodes.includes(panelHost) && !nodes.includes(trigger)) dismiss();
  };
  const onKey = event => {
    if (event.key === 'Escape' && trigger && (!docked || event.composedPath().includes(panelHost))) {
      event.stopPropagation();
      dismiss(true);
    }
  };
  function list(rows) {
    const dl = make('dl');
    for (const [label, value] of rows) dl.append(make('dt', label), make('dd', value));
    return dl;
  }
  function renderHistory(history) {
    const count = history.length;
    if (!count) {
      content.append(make('p', '当前会话尚无已加载的逐轮用量记录。'));
      return;
    }
    content.append(make('p', '当前会话最近 ' + count + ' 条已上报记录，最多显示 20 条。'));
    const chart = make('div', '', 'chart');
    chart.setAttribute('aria-hidden', 'true');
    const max = Math.max(1, ...history.map(turn => (turn.input ?? 0) + (turn.output ?? 0)));
    for (const turn of history) {
      const column = make('div', '', 'column');
      for (const key of ['input', 'output']) {
        if (!(turn[key] > 0)) continue;
        const bar = make('span', '', key);
        bar.style.height = turn[key] / max * 100 + '%';
        column.append(bar);
      }
      chart.append(column);
    }
    const legend = make('p');
    legend.append(make('span', '', 'chart-key input'), '输入', make('span', '', 'chart-key output'), '输出');
    const table = make('table'), head = make('thead'), body = make('tbody'), headers = make('tr');
    table.setAttribute('aria-label', '逐轮 Token 明细');
    for (const label of ['完成时间', '输入', '输出', '缓存读取']) {
      const column = make('th', label);
      column.scope = 'col';
      headers.append(column);
    }
    head.append(headers);
    const time = new Intl.DateTimeFormat('zh-CN', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' });
    for (const turn of history.slice().reverse()) {
      const row = make('tr');
      const date = turn.completedAt === null ? '未上报' : time.format(turn.completedAt);
      row.append(make('td', date + (turn.partial ? '（部分）' : '')));
      for (const key of ['input', 'output', 'cached']) row.append(make('td', format(integer, turn[key])));
      body.append(row);
    }
    table.append(head, body);
    content.append(chart, legend, table);
  }
  function renderActivity() {
    if (!activity) {
      content.append(make('p', '当前桌面尚未提供可读取的会话状态。'));
      return;
    }
    const labels = { approval: '等待审批', input: '等待输入', active: '运行中', queued: '排队中' };
    content.append(list(Object.entries(labels).map(([key, label]) => [label, integer.format(activity.counts[key])])));
    if (!activity.rows.length) {
      content.append(make('p', '当前没有运行中或等待处理的会话。'));
      return;
    }
    let currentGroup, items;
    for (const task of activity.rows) {
      const group = JSON.stringify([task.environmentId, task.project]);
      if (group !== currentGroup) {
        currentGroup = group;
        items = make('ul', '', 'agent-list');
        content.append(make('h3', task.project + ' · ' + task.environment), items);
      }
      const line = make('li');
      const idIsSafe = value => /^[A-Za-z0-9_-]+$/.test(value);
      const canOpen = idIsSafe(task.id) && idIsSafe(task.environmentId);
      const name = make(canOpen ? 'a' : 'span', task.title);
      if (canOpen) {
        name.href = '/' + encodeURIComponent(task.environmentId) + '/' + encodeURIComponent(task.id);
        name.title = task.title;
        name.dataset.focusKey = JSON.stringify(['agent', task.environmentId, task.id]);
      }
      line.append(name, make('span', labels[task.status]));
      items.append(line);
    }
  }
  function renderTasks() {
    const shortcuts = make('div', '', 'views');
    for (const [label, href] of [['官方定时任务', '/settings/scheduled-tasks'], ['官方工作流', '/workflows']]) {
      const link = make('a', label);
      link.href = href;
      shortcuts.append(link);
    }
    content.append(shortcuts);
    if (!taskBoard || !tasks.length) {
      content.append(make('p', taskBoard ? '暂无可读取的环境。' : '当前桌面构建未适配任务数据。'));
      return;
    }
    const labels = {
      blocked: '受策略限制', disabled: '已停用', enabled: '已启用', running: '运行中', waiting: '等待中',
      paused: '已暂停', completed: '已完成', stopped: '已停止', skipped: '已跳过', cancelled: '已取消',
      never: '从未运行', succeeded: '成功', failed: '失败',
    };
    const time = value => new Date(value).toLocaleString('zh-CN', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' });
    for (const environment of tasks) {
      for (const [key, name] of [['scheduled', '定时任务'], ['workflows', '工作流']]) {
        const stream = environment[key];
        content.append(make('h3', environment.label + ' · ' + name));
        if (stream.state !== 'ready' || !stream.rows.length) {
          const status = { loading: '正在读取…', unavailable: '当前环境未提供数据', ready: '暂无记录' };
          content.append(make('p', status[stream.state]));
          continue;
        }
        const items = make('div', '', 'task-list');
        for (const task of stream.rows) {
          const row = make('div', '', 'task-row');
          const query = new URLSearchParams({ env: environment.id, run: task.id });
          const link = make('a', task.title ?? '未命名任务');
          link.href = key === 'scheduled' ? '/settings/scheduled-tasks' : '/workflows?' + query;
          link.dataset.focusKey = JSON.stringify([key, environment.id, task.id]);
          const details = [labels[task.status] ?? '未知状态'];
          if (task.next) details.push('下次 ' + time(task.next));
          if (task.last) details.push((key === 'scheduled' ? '上次 ' : '更新 ') + time(task.last));
          if (task.lastStatus && task.lastStatus !== 'never') details.push('上次结果：' + (labels[task.lastStatus] ?? '未知'));
          row.append(link, make('p', details.join(' · ')));
          items.append(row);
        }
        content.append(items);
        if (stream.total > stream.rows.length) content.append(make('p', '显示 ' + stream.rows.length + ' / ' + stream.total + ' 条，完整记录见官方页面。'));
      }
    }
  }
  function quotaPeriod(window) {
    if (window.durationMinutes && window.durationMinutes < 1440) {
      return window.durationMinutes % 60 === 0 ? window.durationMinutes / 60 + 'h' : window.durationMinutes + 'm';
    }
    if (window.kind === 'weekly' || /^(?:周额度|week(?:ly)?\b)/i.test(window.label)) return '周';
    if (window.kind === 'monthly' || /^(?:月额度|month(?:ly)?\b)/i.test(window.label)) return '月';
    const hours = /^(\d+(?:\.\d+)?)\s*(?:hours?\b|h\b|小时)/i.exec(window.label);
    return hours ? hours[1] + 'h' : window.kind === 'session' ? '短周期' : '额度';
  }
  function countdown(current, resetsAt) {
    const end = Date.parse(resetsAt);
    if (!Number.isFinite(end)) return '';
    let minutes = Math.ceil((end - current) / 60000);
    if (minutes <= 0) return '已到重置时间，等待供应商更新';
    const days = Math.floor(minutes / 1440);
    minutes %= 1440;
    const hours = Math.floor(minutes / 60);
    minutes %= 60;
    const parts = [days && days + '天', hours && hours + '小时', minutes && minutes + '分钟'].filter(Boolean);
    return parts.slice(0, 2).join(' ') + '后重置';
  }
  function renderInline() {
    const value = data ?? {};
    const limits = value.quota ?? [];
    const tightest = [...limits].sort((a, b) => a.remaining - b.remaining)[0];
    const regular = [
      ['context', '上下文', value.contextRate, percent, value.contextRate >= .9],
      ['tokens', 'Token', value.total, compact, false],
      ['cache', '缓存', value.cacheRate, percent, false],
    ].filter(([, , amount]) => amount != null);
    const visibleLimits = density === 'normal' ? [...new Set([...limits.slice(0, 1), tightest, ...limits.slice(1, 2)])].filter(Boolean).slice(0, 2) : [tightest].filter(Boolean);
    const quotaMetrics = visibleLimits.map(limit => ['quota', quotaPeriod(limit), limit.remaining, percent, limit.remaining <= .1, limit.label + '剩余']);
    const metrics = density === 'narrow' ? (quotaMetrics.length ? quotaMetrics : regular.slice(0, 1)) : [...regular, ...quotaMetrics];
    const badgeKey = JSON.stringify([density, metrics.map(([name, label, amount, , , title]) => [name, label, amount, title])]);
    if (badgeKey === chromeKey) return;
    chromeKey = badgeKey;
    const summary = [...regular.map(([, name, amount, printer]) => name + ' ' + printer.format(amount)),
      ...limits.map(limit => limit.label + '剩余 ' + percent.format(limit.remaining))];
    const chips = (metrics.length ? metrics : [['dashboard', '', null, null, false]]).map(([name, label, amount, printer, urgent, accessible]) => {
      const chip = make('span', '', 'metric');
      chip.dataset.kind = name;
      if (urgent) chip.dataset.tone = 'urgent';
      chip.title = amount == null ? '会话用量' : (accessible ?? label) + ' ' + printer.format(amount);
      chip.append(icon(name));
      if (label) chip.append(make('small', label));
      chip.append(make('b', amount == null ? '会话用量' : printer.format(amount)));
      return chip;
    });
    inline.button.replaceChildren(...chips, icon('next'));
    inline.button.title = summary.join(' · ') || '查看当前会话用量';
    inline.button.setAttribute('aria-label', '会话用量' + (summary.length ? '，' + summary.join('，') : '，暂无可用数据'));
  }
  function render() {
    const value = data ?? {};
    panel.dataset.mode = mode;
    title.textContent = mode === 'quick' ? '会话用量' : '增强仪表盘';
    content.replaceChildren();
    overviewButton.setAttribute('aria-pressed', String(view === 'overview'));
    historyButton.setAttribute('aria-pressed', String(view === 'history'));
    activityButton.setAttribute('aria-pressed', String(view === 'activity'));
    tasksButton.setAttribute('aria-pressed', String(view === 'tasks'));
    if (view === 'tasks') {
      renderTasks();
      return;
    }
    if (view === 'activity') {
      renderActivity();
      return;
    }
    if (!data) {
      content.append(make('p', !knownUsageBuild ? '此桌面构建尚未适配会话用量。' :
        activeForm ? '当前会话暂无可用的用量数据。' : '打开一个会话以查看用量。'));
      return;
    }
    if (view === 'history') {
      renderHistory(value.history ?? []);
      return;
    }
    if (value.model) content.append(make('p', value.model, 'model'));
    const tiles = make('div', '', 'usage-summary');
    for (const [name, label, amount, printer, progress] of [
      ['context', '上下文已占用', value.contextRate, percent, value.contextRate],
      ['tokens', '累计 Token', value.total, compact],
      ['cache', '缓存命中率', value.cacheRate, percent],
    ]) {
      if (amount == null) continue;
      const tile = make('div', '', 'usage-tile'), caption = make('span');
      caption.append(icon(name), label);
      tile.append(caption, make('strong', printer.format(amount)));
      if (progress != null) {
        const meter = make('div', '', 'meter'), fill = make('span');
        meter.setAttribute('aria-hidden', 'true');
        fill.style.width = progress * 100 + '%';
        meter.append(fill);
        tile.append(meter);
      }
      tiles.append(tile);
    }
    if (tiles.childElementCount) content.append(tiles);
    if (mode === 'full') content.append(make('h3', '会话明细'), list([
      ['上下文已用 / 上限', format(integer, value.used) + ' / ' + format(integer, value.max)],
      ['累计处理 Token', format(integer, value.total)],
    ]), make('h3', '最近一轮'), list([
      ['输入 Token', format(integer, value.input)],
      ['输出 Token', format(integer, value.output)],
      ['缓存读取 Token', format(integer, value.cached)],
      ['缓存命中率（' + value.cachePeriod + '）', format(percent, value.cacheRate)],
    ]));
    if (value.quota.length || mode === 'full') content.append(make('h3', '当前供应商额度'));
    for (const window of value.quota) {
      const resetsAt = Date.parse(window.resetsAt);
      const quota = make('div', '', 'quota'), line = make('div', '', 'quota-line'), meter = make('div', '', 'meter'), fill = make('span');
      line.append(make('span', window.label), make('b', '剩余 ' + percent.format(window.remaining)));
      meter.setAttribute('aria-hidden', 'true');
      fill.style.width = window.remaining * 100 + '%';
      meter.append(fill);
      quota.append(line, meter);
      if (Number.isFinite(resetsAt)) {
        const reset = make('p', countdown(Date.now(), window.resetsAt));
        reset.dataset.resetAt = window.resetsAt;
        reset.title = new Date(resetsAt).toLocaleString('zh-CN');
        quota.append(reset);
      }
      content.append(quota);
    }
    if (!value.quota.length && mode === 'full') content.append(make('p', '未上报'));
    if (value.quota.length && Number.isFinite(Date.parse(value.quotaCheckedAt))) {
      content.append(make('p', '额度更新时间 ' + new Date(value.quotaCheckedAt).toLocaleString('zh-CN')));
    }
    if (mode === 'quick' && !tiles.childElementCount && !value.quota.length) content.append(make('p', '等待当前会话上报用量。'));
    if (trigger) position();
  }
  function update() {
    const forms = Array.from(document.querySelectorAll(composerSelector));
    const visible = element => element.getClientRects().length > 0 && !element.closest('[inert], [aria-hidden="true"]');
    const focused = document.activeElement?.closest?.(composerSelector);
    const current = focused && visible(focused) ? focused : (forms.includes(activeForm) && visible(activeForm) ? activeForm : forms.find(visible));
    if (current !== activeForm && trigger === inline.button && mode === 'quick') dismiss();
    activeForm = current;
    const control = current && [...current.querySelectorAll(controlsSelector)].find(visible);
    if (control && inline.host.parentElement !== control) control.append(inline.host);
    else if (!control) inline.host.remove();
    if (current) {
      const span = current.getBoundingClientRect().width;
      density = span < 560 ? 'narrow' : span < 635 ? 'compact' : 'normal';
      inline.host.dataset.density = density;
    }
    const menu = [...document.querySelectorAll('[data-slot="sidebar-content"]')].find(element =>
      !element.closest('[role="dialog"]') && visible(element));
    if (menu && sidebar.host.parentElement !== menu) menu.prepend(sidebar.host);
    else if (!menu) sidebar.host.remove();
    try { activity = readActivity?.(menu) ?? null; }
    catch { activity = null; }
    tasks = taskBoard?.setEnvironments(trigger && view === 'tasks' ? activity?.environments ?? [] : []) ?? [];
    const pending = activity ? activity.counts.approval + activity.counts.input : 0;
    const running = activity ? activity.counts.active + activity.counts.queued : 0;
    const nextSidebarKey = pending + ':' + running;
    if (nextSidebarKey !== sidebarKey) {
      sidebarKey = nextSidebarKey;
      const badges = [];
      if (pending) badges.push(make('span', '待处理 ' + pending, 'counter urgent'));
      if (running) badges.push(make('span', '在途 ' + running, 'counter'));
      sidebar.button.replaceChildren(icon('dashboard'), make('span', '增强仪表盘', 'name'), ...badges);
    }
    if (trigger && !docked && !trigger.getRootNode().host?.isConnected) dismiss();
    official.hidden = !officialUsage();
    if (translation) language.setAttribute('aria-pressed', String(translation.enabled()));
    try { data = current ? readUsage(current, Boolean(trigger) && view === 'history') : null; }
    catch { data = null; }
    renderInline();
    if (!trigger) return;
    const scope = JSON.stringify([mode, view, ['overview', 'history'].includes(view) ? data?.threadKey ?? location.pathname : null]);
    const payload = view === 'activity' ? activity : view === 'tasks' ? tasks : data;
    const key = JSON.stringify([Boolean(current), scope, payload]);
    if (key !== rendered) {
      const preserve = scope === scrollKey;
      const top = preserve ? content.scrollTop : 0;
      const focusedKey = preserve && root.activeElement?.dataset.focusKey;
      const restoreFocus = focusedKey && content.contains(root.activeElement);
      rendered = key;
      scrollKey = scope;
      render();
      content.scrollTop = top;
      if (restoreFocus) {
        const control = [...content.querySelectorAll('[data-focus-key]')].find(element => element.dataset.focusKey === focusedKey);
        (control ?? panel).focus({ preventScroll: true });
      }
      position();
    }
    for (const reset of content.querySelectorAll('[data-reset-at]')) {
      const label = countdown(Date.now(), reset.dataset.resetAt);
      if (reset.textContent !== label) reset.textContent = label;
    }
  }

  overviewButton.addEventListener('click', () => { view = fullView = 'overview'; update(); });
  historyButton.addEventListener('click', () => { view = fullView = 'history'; update(); });
  activityButton.addEventListener('click', () => { view = fullView = 'activity'; update(); });
  tasksButton.addEventListener('click', () => { view = fullView = 'tasks'; update(); });
  language.addEventListener('click', () => { translation?.toggle(); update(); });
  expand.addEventListener('click', () => {
    mode = 'full';
    view = fullView;
    syncDock();
    update();
    panel.focus({ preventScroll: true });
  });
  function officialUsage() {
    return document.querySelector('a[href="/usage"], button[aria-label="Usage"], button[aria-label="用量"]');
  }
  official.addEventListener('click', () => {
    const target = officialUsage();
    if (target) { dismiss(); target.click(); }
  });
  close.addEventListener('click', () => dismiss(true));
  document.addEventListener('pointerdown', onPointer, true);
  document.addEventListener('keydown', onKey, true);
  const onResize = () => { syncDock(); update(); position(); };
  const onVisibility = () => {
    if (document.hidden) taskBoard?.setEnvironments([]);
    else { update(); position(); }
  };
  window.addEventListener('resize', onResize);
  document.addEventListener('visibilitychange', onVisibility);
  document.head.append(dockRules);
  document.body.append(panelHost);
  update();
  const timer = setInterval(() => { if (!document.hidden) update(); }, 750);
  return () => {
    clearInterval(timer);
    taskBoard?.dispose();
    window.removeEventListener('resize', onResize);
    document.removeEventListener('visibilitychange', onVisibility);
    document.removeEventListener('pointerdown', onPointer, true);
    document.removeEventListener('keydown', onKey, true);
    inline.host.remove();
    sidebar.host.remove();
    panelHost.remove();
    dockRules.remove();
  };
}
