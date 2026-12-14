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
  const byName = new Map(groups.map((group) => [group.name, group]));
  assert.deepEqual(groups.slice(0, 5).map((group) => group.name), ['♻️ 自动选择', '✋ 手动选择', '🤖 AI', '🇭🇰 香港', '🇺🇸 美国']);
  for (const name of ['♻️ 自动测速', '🤖 AI自动测速', '🇭🇰 香港自动测速', '🇺🇸 美国自动测速']) {
    const group = byName.get(name);
    assert.equal(group.hidden, true);
    assert.equal(group.interval, 200);
    assert.equal(group.tolerance, 30);
  }
  assert.equal(byName.get('♻️ 自动选择').type, 'select');
  assert.deepEqual(byName.get('♻️ 自动选择').proxies.slice(0, 1), ['♻️ 自动测速']);
  assert.deepEqual(byName.get('✋ 手动选择').proxies, ['US Test Node', 'HK Test Node']);
  assert.deepEqual(byName.get('🤖 AI').proxies, ['🤖 AI自动测速', 'US Test Node']);
  assert.deepEqual(byName.get('🇭🇰 香港').proxies, ['🇭🇰 香港自动测速', 'HK Test Node']);
  assert.deepEqual(byName.get('🇺🇸 美国').proxies, ['🇺🇸 美国自动测速', 'US Test Node']);
  assert.deepEqual(byName.get('🤖 AI自动测速').proxies, ['US Test Node']);
  assert.deepEqual(byName.get('🇭🇰 香港自动测速').proxies, ['HK Test Node']);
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
