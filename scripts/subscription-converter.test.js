'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { parseVlessSubscription, clashConfig, singboxConfig } = require('./subscription-converter');

const wsLink = 'vless://123e4567-e89b-12d3-a456-426614174000@us.example.com:443?security=tls&type=ws&sni=front.example&host=front.example&path=%2Fedge#US%20Test%20Node';

test('parses plaintext and base64 VLESS subscriptions', () => {
  const encoded = Buffer.from(`${wsLink}\n`).toString('base64');
  assert.equal(parseVlessSubscription(wsLink)[0].name, 'US Test Node');
  assert.equal(parseVlessSubscription(encoded)[0].transport, 'ws');
});

test('converts VLESS nodes to Clash YAML-compatible JSON and sing-box JSON', () => {
  const nodes = parseVlessSubscription(wsLink);
  const clash = JSON.parse(clashConfig(nodes));
  const singbox = JSON.parse(singboxConfig(nodes));
  assert.deepEqual(clash['proxy-groups'].map((group) => group.name), ['♻️ 自动选择', '✋ 手动选择', '🤖 AI']);
  assert.equal(clash['proxy-groups'][0].interval, 200);
  assert.equal(clash['proxy-groups'][0].tolerance, 30);
  assert.deepEqual(clash['proxy-groups'][2].proxies, ['US Test Node']);
  assert.ok(clash.rules.includes('RULE-SET,ads,REJECT'));
  assert.equal(clash.proxies[0]['ws-opts'].path, '/edge');
  assert.equal(clash.proxies[0].servername, 'front.example');
  assert.equal(singbox.outbounds.find((outbound) => outbound.tag === 'US Test Node').transport.type, 'ws');
});

test('reports unsupported node protocols and transports', () => {
  assert.throws(() => parseVlessSubscription('vmess://example'), /does not contain VLESS/);
  assert.throws(
    () => parseVlessSubscription('vless://123e4567-e89b-12d3-a456-426614174000@example.com:443?type=xhttp'),
    /Unsupported VLESS transport "xhttp"/,
  );
  assert.throws(() => clashConfig(parseVlessSubscription(wsLink.replace('US%20Test%20Node', 'Node'))), /No US VLESS nodes/);
});
