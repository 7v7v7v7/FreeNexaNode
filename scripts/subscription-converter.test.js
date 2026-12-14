'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { parseVlessSubscription, clashConfig, singboxConfig } = require('./subscription-converter');

const wsLink = 'vless://123e4567-e89b-12d3-a456-426614174000@us.example.com:443?security=tls&type=ws&sni=front.example&host=front.example&path=%2Fedge#US%20Test%20Node';
const hkLink = 'vless://123e4567-e89b-12d3-a456-426614174001@hk.example.com:443?security=tls&type=tcp#HK%20Test%20Node';
const mixedSubscription = `${wsLink}\n${hkLink}`;

test('parses plaintext and base64 VLESS subscriptions', () => {
  const encoded = Buffer.from(`${wsLink}\n`).toString('base64');
  assert.equal(parseVlessSubscription(wsLink)[0].name, 'US Test Node');
  assert.equal(parseVlessSubscription(encoded)[0].transport, 'ws');
});

test('converts VLESS nodes to Clash YAML-compatible JSON and sing-box JSON', () => {
  const nodes = parseVlessSubscription(mixedSubscription);
  const clash = JSON.parse(clashConfig(nodes));
  const singbox = JSON.parse(singboxConfig(nodes));
  const groups = clash['proxy-groups'];
  assert.deepEqual(groups.map((group) => group.name), ['♻️ 自动选择', '✋ 手动选择', '🤖 AI', '🇭🇰 香港', '🇺🇸 美国']);
  for (const group of [groups[0], groups[2], groups[3], groups[4]]) {
    assert.equal(group.interval, 200);
    assert.equal(group.tolerance, 30);
  }
  assert.deepEqual(groups[2].proxies, ['US Test Node']);
  assert.deepEqual(groups[3].proxies, ['HK Test Node']);
  assert.deepEqual(groups[4].proxies, ['US Test Node']);
  assert.ok(clash.rules.includes('RULE-SET,ads,REJECT'));
  assert.equal(clash.proxies[0]['ws-opts'].path, '/edge');
  assert.equal(clash.proxies[0].servername, 'front.example');
  assert.equal(singbox.outbounds.find((outbound) => outbound.tag === 'US Test Node').transport.type, 'ws');
  assert.equal(singbox.outbounds.find((outbound) => outbound.tag === 'HK Test Node').server, 'hk.example.com');
});

test('reports unsupported node protocols and transports', () => {
  assert.throws(() => parseVlessSubscription('vmess://example'), /does not contain VLESS/);
  assert.throws(
    () => parseVlessSubscription('vless://123e4567-e89b-12d3-a456-426614174000@example.com:443?type=xhttp'),
    /Unsupported VLESS transport "xhttp"/,
  );
  assert.throws(() => clashConfig(parseVlessSubscription(hkLink)), /No US VLESS nodes/);
  assert.throws(() => clashConfig(parseVlessSubscription(wsLink)), /No Hong Kong VLESS nodes/);
});
