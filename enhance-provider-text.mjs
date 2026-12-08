// Provider status messages interpolate account, driver and environment names.
// Keep the dynamic values intact and translate only recognized UI phrases.
export function providerSettingsText(phrase) {
  const labels = {
    on: '所在环境',
    Authenticated: '已登录',
    'Not authenticated': '未登录',
    'Custom API endpoint': '自定义 API 端点',
    'Installed · Sign-in not checked': '已安装 · 尚未检查登录状态',
    'Sign-in not checked': '尚未检查登录状态',
    Installed: '已安装',
    'Installed.': '已安装。',
    'Not installed.': '未安装。',
    'Needs attention': '需要处理',
    'Reads its conversation history.': '读取该供应商的会话历史。',
    'Antigravity is installed. Google account access is not checked yet.': '已安装 Antigravity，尚未检查 Google 账户访问权限。',
    'Google account access is not checked yet.': '尚未检查 Google 账户访问权限。',
    'Google account and Gemini Enterprise use your existing plan. Gemini API key and Agent Platform charge per use to your key or Google Cloud project.': '使用 Google 账户或 Gemini Enterprise 登录时沿用现有套餐。使用 Gemini API 密钥或 Agent Platform 时，费用按用量计入对应密钥或 Google Cloud 项目。',
    'The configured Antigravity runtime is unavailable.': '所配置的 Antigravity 运行时不可用。',
    'The configured Antigravity runtime has not been checked.': '尚未检查所配置的 Antigravity 运行时。',
    'The provider is installed, but the server could not fully verify it.': '已安装此供应商，但服务器未能完成验证。',
    'Sign in on': '登录设备：',
    'Connect on': '连接设备：',
  };
  if (Object.hasOwn(labels, phrase)) return labels[phrase];
  const login = /^Sign in on (.+)\.$/.exec(phrase);
  if (login) return '请在 ' + login[1] + ' 上登录。';
  const combined = /^Installed · Sign-in not checked\s*·\s*Antigravity is installed\. Google account access is not checked yet\.$/.exec(phrase);
  if (combined) return labels['Installed · Sign-in not checked'] + ' · ' + labels['Antigravity is installed. Google account access is not checked yet.'];
  const auth = /^(Authenticated|Not authenticated)\s*·\s*(.+)$/.exec(phrase);
  if (auth) {
    const method = /^(ChatGPT (?:Plus|Pro(?: \d+)?)) Subscription$/.exec(auth[2]);
    return labels[auth[1]] + ' · ' + (method ? method[1] + ' 订阅' : Object.hasOwn(labels, auth[2]) ? labels[auth[2]] : auth[2]);
  }
  if (/^(?:ChatGPT (?:Plus|Pro(?: \d+)?)) Subscription$/.test(phrase)) return phrase.replace(/ Subscription$/, ' 订阅');
  const warning = /^(·\s*)?(Antigravity is installed\. Google account access is not checked yet\.)$/.exec(phrase);
  if (warning) return (warning[1] ?? '') + labels[warning[2]];
}
