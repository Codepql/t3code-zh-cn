export function mountReplyUsage(readReplyUsage) {
  const selector = '[data-message-role="assistant"][data-message-id]';
  const label = 'data-t3code-enhance-reply-usage';
  const styleId = 't3code-enhance-reply-usage-style';
  const format = new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 });
  const exact = new Intl.NumberFormat('zh-CN');
  const percent = new Intl.NumberFormat('zh-CN', { style: 'percent', maximumFractionDigits: 0 });

  let styleNode = document.getElementById(styleId);
  if (!styleNode) {
    styleNode = document.createElement('style');
    styleNode.id = styleId;
    styleNode.textContent = `
      [${label}] { display: inline-flex; flex-wrap: wrap; align-items: center; gap: 7px;
        margin-block-start: 6px; padding: 2px 9px; border-radius: 999px;
        font: 11px/1.45 system-ui, -apple-system, sans-serif; font-variant-numeric: tabular-nums;
        color: var(--muted-foreground, GrayText);
        background: color-mix(in srgb, var(--foreground, CanvasText) 4%, transparent);
        border: 1px solid color-mix(in srgb, var(--foreground, CanvasText) 10%, transparent);
        opacity: .8; transition: opacity 150ms ease, background 150ms ease, border-color 150ms ease; }
      [${label}]:hover { opacity: 1;
        background: color-mix(in srgb, var(--foreground, CanvasText) 6.5%, transparent);
        border-color: color-mix(in srgb, var(--foreground, CanvasText) 16%, transparent); }
      [${label}] .t3e-item { display: inline-flex; align-items: center; gap: 4px; }
      [${label}] .t3e-dot { width: 6px; height: 6px; border-radius: 999px; flex: none; }
      [${label}] .t3e-input { background: light-dark(#2563eb, #60a5fa); }
      [${label}] .t3e-cache { background: light-dark(#059669, #34d399); }
      [${label}] .t3e-output { background: light-dark(#7c3aed, #a78bfa); }
      [${label}] .t3e-val { color: var(--foreground, CanvasText); font-weight: 550; }
      [${label}] .t3e-hit { color: light-dark(#15803d, #4ade80); font-weight: 600; }
      [${label}] .t3e-tag { padding: 0 5px; border-radius: 999px; font-size: 10px;
        background: color-mix(in srgb, var(--foreground, CanvasText) 7%, transparent); }
    `;
    document.head.append(styleNode);
  }

  function makeItem(dotClass, caption, amount, extra) {
    const item = document.createElement('span');
    item.className = 't3e-item';
    const dot = document.createElement('span');
    dot.className = 't3e-dot ' + dotClass;
    const val = document.createElement('span');
    val.className = 't3e-val';
    val.textContent = format.format(amount);
    item.append(dot, caption + ' ', val);
    if (extra) {
      const hit = document.createElement('span');
      hit.className = 't3e-hit';
      hit.textContent = extra;
      item.append(' ', hit);
    }
    return item;
  }

  function update() {
    const displayed = new Map();
    for (const row of document.querySelectorAll(selector)) {
      if (!row.getClientRects().length || row.closest('[inert],[aria-hidden="true"]')) continue;
      let usage;
      try { usage = readReplyUsage(row); } catch { continue; }
      if (usage) displayed.set(usage.turnId, { row, usage });
    }
    const activeRows = new Set();
    for (const { row, usage } of displayed.values()) {
      activeRows.add(row);
      const hitRate = usage.input > 0 && usage.cached !== null && usage.cached <= usage.input
        ? usage.cached / usage.input : null;
      const key = JSON.stringify([usage.input, usage.cached, usage.output, usage.partial]);
      let badge = row.querySelector(':scope > [' + label + ']');
      if (!badge) {
        badge = document.createElement('div');
        badge.setAttribute(label, '');
        row.append(badge);
      }
      if (badge.dataset.key !== key) {
        badge.dataset.key = key;
        const nodes = [];
        if (usage.input !== null) nodes.push(makeItem('t3e-input', '输入', usage.input));
        if (usage.cached !== null) {
          nodes.push(makeItem('t3e-cache', '缓存', usage.cached, hitRate !== null ? '(' + percent.format(hitRate) + ')' : null));
        }
        if (usage.output !== null) nodes.push(makeItem('t3e-output', '输出', usage.output));
        if (usage.partial) {
          const tag = document.createElement('span');
          tag.className = 't3e-tag';
          tag.textContent = '部分上报';
          nodes.push(tag);
        }
        badge.replaceChildren(...nodes);
        const pairs = [['输入', usage.input], ['缓存读取', usage.cached], ['输出', usage.output]].filter(([, count]) => count !== null);
        badge.title = pairs.map(([k, count]) => k + ' ' + exact.format(count) + ' Token').join(' · ') +
          (hitRate !== null ? ' · 缓存命中 ' + percent.format(hitRate) : '');
      }
    }
    for (const badge of document.querySelectorAll('[' + label + ']')) {
      if (!activeRows.has(badge.parentElement)) badge.remove();
    }
  }
  update();
  const timer = setInterval(() => { if (!document.hidden) update(); }, 800);
  return () => {
    clearInterval(timer);
    for (const badge of document.querySelectorAll('[' + label + ']')) badge.remove();
    document.getElementById(styleId)?.remove();
  };
}
