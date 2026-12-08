export function mountReplyUsage(readReplyUsage) {
  const selector = '[data-message-role="assistant"][data-message-id]';
  const label = 'data-t3code-enhance-reply-usage';
  const format = new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 });
  const exact = new Intl.NumberFormat('zh-CN');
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
      const pairs = [['输入', usage.input], ['输出', usage.output], ['缓存读取', usage.cached]].filter(([, count]) => count !== null);
      const summary = ['本轮 Token', ...pairs.map(([key, count]) => key + ' ' + format.format(count))];
      if (usage.partial) summary.push('部分上报');
      let badge = row.querySelector(':scope > [' + label + ']');
      if (!badge) {
        badge = document.createElement('div');
        badge.setAttribute(label, '');
        badge.style.cssText = 'margin-block-start:4px;font:11px/1.5 system-ui,sans-serif;color:var(--muted-foreground,GrayText);font-variant-numeric:tabular-nums';
        row.append(badge);
      }
      const text = summary.join(' · ');
      if (badge.textContent !== text) badge.textContent = text;
      badge.title = pairs.map(([key, count]) => key + ' ' + exact.format(count) + ' Token').join(' · ');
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
  };
}
