import assert from 'node:assert/strict';
import test from 'node:test';
import { providerSettingsText } from '../src/enhance/provider-text.mjs';

test('provider status phrases keep environment, account and plan names', () => {
  assert.equal(providerSettingsText('Authenticated · ChatGPT Plus Subscription'), '已登录 · ChatGPT Plus 订阅');
  assert.equal(providerSettingsText('Authenticated · Custom API endpoint'), '已登录 · 自定义 API 端点');
  assert.equal(providerSettingsText('Authenticated · pi'), '已登录 · pi');
  assert.equal(providerSettingsText('Sign in on Workstation.example.'), '请在 Workstation.example 上登录。');
  assert.equal(providerSettingsText('Installed · Sign-in not checked'), '已安装 · 尚未检查登录状态');
  assert.match(providerSettingsText('· Antigravity is installed. Google account access is not checked yet.'), /^· 已安装 Antigravity/);
  assert.equal(providerSettingsText('Antigravity'), undefined);
  assert.equal(providerSettingsText('v0.174.0'), undefined);
});
