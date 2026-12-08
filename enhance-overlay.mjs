// Runs inside the desktop renderer. All data is supplied by the launcher.
export function mountOverlay(dictionary, nativeSettings = {}, mountDashboard, readUsage, translateProviderText) {
  if (location.protocol !== 't3code:' || location.host !== 'app' || !document.body) return false;
  const id = 't3code-enhance-overlay';
  const preferenceKey = 't3code-enhance:translate-ui';
  if (window[id]?.isConnected()) return true;
  window[id]?.dispose();

  const host = document.createElement('div');
  host.id = id;
  const root = host.attachShadow({ mode: 'open' });
  root.innerHTML = `<style>
    :host { position: fixed; inset: auto 16px 16px auto; z-index: 2147483647;
      --accent: light-dark(#2563eb, #60a5fa);
      font: 12px/1.4 system-ui, -apple-system, sans-serif; color-scheme: light dark; }
    :host([hidden]) { display: none; }
    div { display: flex; color: var(--foreground, CanvasText); }
    button { display: inline-flex; align-items: center; gap: 6px; font: inherit; font-weight: 550;
      color: var(--muted-foreground, GrayText); background: var(--popover, Canvas);
      border: 1px solid color-mix(in srgb, currentColor 16%, transparent);
      border-radius: 999px; min-height: 30px; padding: 0 12px; cursor: pointer;
      box-shadow: 0 6px 20px oklch(0 0 0 / .14), 0 1px 4px oklch(0 0 0 / .08);
      transition: background 150ms ease, border-color 150ms ease, color 150ms ease, transform 150ms ease; }
    .dot { width: 7px; height: 7px; border-radius: 999px;
      background: color-mix(in srgb, currentColor 32%, transparent); transition: background 150ms ease; }
    button[aria-pressed="true"] { color: var(--accent);
      background: color-mix(in srgb, var(--accent) 12%, var(--popover, Canvas));
      border-color: color-mix(in srgb, var(--accent) 38%, transparent); }
    button[aria-pressed="true"] .dot { background: var(--accent); }
    button:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
    @media (hover: hover) { button:hover { border-color: color-mix(in srgb, var(--accent) 45%, transparent); transform: translateY(-1px); } }
    @media (prefers-reduced-motion: reduce) { button, .dot { transition: none; transform: none !important; } }
  </style><div role="group" aria-label="T3 Code 增强">
    <button type="button" aria-label="界面汉化" aria-pressed="false"><span class="dot" aria-hidden="true"></span><span>汉化</span></button>
  </div>`;
  const button = root.querySelector('button');
  const settings = '[data-app-modal][data-slot="dialog-popup"][aria-label="Settings"], [data-app-modal][data-slot="dialog-popup"][aria-label="设置"]';
  const controls = 'header, nav, [role="menu"], [role="menubar"], button, [role="button"], [role="tab"]';
  const excluded = 'pre, code, input, textarea, [contenteditable], [role="log"], [role="textbox"], [role="article"], article, [data-message-id], script, style';
  const settingsLabels = {
    Code: '代码',
    'Source control & issues': '源代码管理与议题',
    'Navigation entries': '导航项',
    'Choose which links appear in the sidebar. Settings always stays visible. Saved on this device.': '选择侧边栏中显示的链接。设置始终可见。仅保存在此设备上。',
    'Terminal close confirmation': '关闭终端确认',
    'Ask before closing terminals and stopping their running processes.': '关闭终端并停止其中正在运行的进程前询问。',
    'Subagents and side chats': '子智能体和侧聊',
    'Open subagents and side chats in': '子智能体和侧聊的打开位置',
    'Side panel': '侧边面板',
    'Main view': '主视图',
    'Where a click opens a subagent, a side chat, or a thread on a linked environment. Ctrl-click or middle-click opens it in the main view instead.': '设置点击子智能体、侧聊或已连接环境中的会话时的打开位置。按住 Ctrl 点击或用鼠标中键点击，可在主视图中打开。',
    'Queue follow-ups while the agent runs or steer the current run. Press Ctrl + Enter to do the opposite for one message.': '智能体运行时，可将后续消息加入队列，也可用来引导当前任务。按 Ctrl + Enter 可让这条消息采用另一种方式。',
    'HTML preview width': 'HTML 预览宽度',
    'Match chat': '与聊天区同宽',
    'Tap to toggle, hold to talk.': '轻按切换，按住说话。',
    'Where your speech is turned into text.': '选择在哪里将语音转换为文字。',
    'Skip silence and background noise before transcribing.': '转写前跳过静音和背景噪声。',
    'Shared dictionary': '共享词典',
    'Used by everyone who dictates on this environment.': '此环境中使用语音输入的所有人共用此词典。',
    'Capture a window and attach it to your current draft.': '截取一个窗口并附加到当前草稿。',
    'Checked just now': '刚刚检查',
    'Usage access': '用量访问权限',
    'No usage sources configured.': '尚未配置用量来源。',
    'Profiles separate cookies and logins. Incognito data is cleared when the app closes.': '各个配置文件分别保存 Cookie 和登录状态。关闭应用时会清除无痕浏览数据。',
    'Your default browser': '默认浏览器',
    'Show the floating preview when an agent opens a browser or device unless the agent says otherwise, and when you close the right panel.': '智能体打开浏览器或设备时会显示悬浮预览，除非智能体另有指定。关闭右侧面板时也会显示。',
    'Not installed': '未安装',
    'New agent sessions can open and drive these devices. agent-device:': '新的智能体会话可以打开和操作这些设备。agent-device:',
    "Commands that run in this project's checkout or its worktree, with optional shortcuts.": '在此项目的检出目录或工作树中运行的命令，可以为命令设置快捷键。',
    'Repositories': '仓库',
    'Not connected. Add your API token to list its issues.': '尚未连接。添加 API 令牌后即可列出议题。',
    'Standby': '待机',
    'Preview tunnel': '预览隧道',
    "Lets other devices open this machine's local servers: browser tabs loaded on the device, Open on this device, and port forwarding. Off: browser tabs stream from this machine.": '允许其他设备打开本机的本地服务，包括在设备上加载浏览器标签页、在此设备上打开以及端口转发。关闭后，浏览器标签页将从本机串流。',
    'Configure relay (admin)': '配置中继（管理员）',
    "Run multi-step workflows from files in the workflows folder of this server's T3 home. Open them from the command palette. While off, nothing in that folder runs; runs wait until it is on again.": '运行此服务器 T3 主目录下 workflows 文件夹中定义的多步骤工作流。可从命令面板打开。关闭时暂停运行该文件夹中的工作流，重新开启后继续。',
    'MCP gateway': 'MCP 网关',
    "Agents reach HTTP MCP servers through T3 Code, which signs them in and keeps the sign-in out of the agent's config. Servers signed in elsewhere sign in again here. Open threads switch over when their agent restarts.": '智能体通过 T3 Code 访问 HTTP MCP 服务器，由 T3 Code 负责登录，登录信息无需写入智能体配置。已在其他位置登录的服务器需在这里重新登录。已打开的会话会在智能体重启时切换。',
    'Agent feedback': '智能体反馈',
    "Run T3 Code's CLI as `t3` from any terminal.": '可在任意终端使用 `t3` 运行 T3 Code 的命令行工具。',
    'How we handle your data, including the pseudonymous product usage data T3 Code collects.': '了解我们如何处理数据，包括 T3 Code 收集的使用化名标识的产品使用数据。',
  };
  const originals = new Map();
  const placeholders = new Map();
  let enabled = false;
  function restore(node) {
    const saved = originals.get(node);
    originals.delete(node);
    if (saved && node.data === saved.translation) node.data = saved.current;
  }
  function restorePlaceholder(element) {
    const saved = placeholders.get(element);
    placeholders.delete(element);
    if (saved && element.getAttribute('placeholder') === saved.translation) {
      element.setAttribute('placeholder', saved.current);
    }
  }
  function translatePlaceholder(element) {
    if (!element.closest(settings)) return restorePlaceholder(element);
    const current = element.getAttribute('placeholder');
    if (placeholders.get(element)?.translation === current) return;
    placeholders.delete(element);
    const phrase = current?.trim();
    if (!phrase || !Object.hasOwn(dictionary, phrase) || dictionary[phrase] === phrase) return;
    const translation = current.replace(phrase, () => dictionary[phrase]);
    placeholders.set(element, { current, translation });
    element.setAttribute('placeholder', translation);
  }
  function navigationCount(node) {
    const trigger = node.parentElement;
    if (trigger.getAttribute('data-slot') !== 'menu-trigger') return;
    const words = Array.from(trigger.childNodes).filter(n => n.nodeType === Node.TEXT_NODE && n.data.trim());
    const parts = words.map(n => (originals.get(n)?.current ?? n.data).trim());
    if (parts.length !== 4 || !/^\d+$/.test(parts[0]) || parts[1] !== 'of' || !/^\d+$/.test(parts[2]) || parts[3] !== 'on') return;
    if (node === words[1]) return '/';
    if (node === words[3]) return '项已开启';
  }
  function snoozePreview(phrase) {
    if (!phrase.startsWith('Menu now: ')) return;
    const options = { 'This evening': '今天晚上', Tomorrow: '明天', 'Next week': '下周', Indefinitely: '无限期' };
    const labels = phrase.slice('Menu now: '.length).split(' · ').map(label => {
      if (Object.hasOwn(options, label)) return options[label];
      return label.replace(/^In (\d+) (hour|minute)s?$/, (_, count, unit) =>
        count + (unit === 'hour' ? ' 小时后' : ' 分钟后'));
    });
    return '当前菜单：' + labels.join(' · ');
  }
  const translate = node => {
    const parent = node.parentElement;
    const inSettings = parent?.closest(settings) ||
      (parent?.closest('[role="listbox"], [role="menu"]') && document.querySelector(settings));
    if ((!inSettings && !parent?.closest(controls)) || parent.closest(excluded)) return restore(node);
    const current = node.data;
    if (originals.get(node)?.translation === current) return;
    originals.delete(node);
    const phrase = current.trim();
    if (!phrase) return;
    const inProviders = inSettings && inSettings.querySelector('[data-provider-detail]');
    const localized = (inSettings && ((inProviders && translateProviderText?.(phrase)) || navigationCount(node) || snoozePreview(phrase) || (Object.hasOwn(settingsLabels, phrase) && settingsLabels[phrase]) ||
      (Object.hasOwn(nativeSettings, phrase) && nativeSettings[phrase]))) ||
      (Object.hasOwn(dictionary, phrase) && dictionary[phrase]);
    if (!localized || localized === phrase) return;
    const translation = current.replace(phrase, () => localized);
    originals.set(node, { current, translation });
    node.data = translation;
  };
  const scan = node => {
    if (node.nodeType === Node.TEXT_NODE) return translate(node);
    if (node.nodeType !== Node.ELEMENT_NODE || node === host || node.closest(excluded)) return;
    if (node.matches('input[placeholder]')) translatePlaceholder(node);
    for (const element of node.querySelectorAll('input[placeholder]')) translatePlaceholder(element);
    const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) translate(walker.currentNode);
  };
  const observer = new MutationObserver(records => {
    placeOverlay();
    if (!enabled) return;
    for (const record of records) {
      if (record.type === 'characterData') translate(record.target);
      else if (record.type === 'attributes') translatePlaceholder(record.target);
      else for (const node of record.addedNodes) scan(node);
    }
    for (const node of originals.keys()) {
      if (!node.isConnected) restore(node);
    }
    for (const element of placeholders.keys()) {
      if (!element.isConnected) restorePlaceholder(element);
    }
  });
  function placeOverlay() {
    const container = document.querySelector(settings) ?? document.body;
    if (host.parentElement !== container) container.append(host);
    host.hidden = Boolean(mountDashboard) && container === document.body;
  }
  function disable() {
    enabled = false;
    for (const node of originals.keys()) restore(node);
    for (const element of placeholders.keys()) restorePlaceholder(element);
    button.setAttribute('aria-pressed', 'false');
  }
  function enable() {
    enabled = true;
    button.setAttribute('aria-pressed', 'true');
    scan(document.body);
  }
  button.addEventListener('click', () => {
    if (enabled) disable();
    else enable();
    try { localStorage.setItem(preferenceKey, enabled ? '1' : '0'); }
    catch { /* The current window still works if browser storage is unavailable. */ }
  });
  placeOverlay();
  observer.observe(document.body, { childList: true, subtree: true, characterData: true, attributeFilter: ['placeholder'] });
  const disposeDashboard = mountDashboard?.(readUsage, { enabled: () => enabled, toggle: () => button.click() });
  window[id] = {
    isConnected: () => host.isConnected,
    dispose() { disposeDashboard?.(); observer.disconnect(); disable(); host.remove(); delete window[id]; },
  };
  try {
    if (localStorage.getItem(preferenceKey) === '1') enable();
  } catch { /* Default to off if browser storage is unavailable. */ }
  return true;
}
