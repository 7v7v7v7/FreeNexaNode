'use strict';

const SUPPORTED_TRANSPORTS = new Set(['tcp', 'ws', 'grpc']);
const US_NODE_NAME = /(?:美国|美西|美东|🇺🇸|\b(?:US|USA|United States|America)\b|洛杉矶|圣何塞|达拉斯|芝加哥|西雅图|硅谷|凤凰城|费利蒙|纽约|波特兰|圣迭戈|休斯顿|Los Angeles|San Jose|Dallas|Chicago|Seattle|Silicon Valley|Phoenix|Fremont|New York|Portland|San Diego|Houston)/i;
const HK_NODE_NAME = /(?:香港|港岛|九龙|新界|🇭🇰|\bHK\b|Hong\s?Kong)/i;

function decodeSubscription(content) {
  const text = content.trim();
  if (!text) throw new Error('Subscription is empty');

  const candidates = [text];
  const base64 = text.replace(/\s+/g, '').replace(/-/g, '+').replace(/_/g, '/');
  if (/^[A-Za-z0-9+/]*={0,2}$/.test(base64)) {
    try {
      candidates.push(Buffer.from(base64, 'base64').toString('utf8'));
    } catch {}
  }

  for (const candidate of candidates) {
    const lines = candidate.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
    if (lines.some((line) => line.startsWith('vless://'))) return lines;
  }
  throw new Error('Subscription does not contain VLESS links');
}

function decodeLabel(value) {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

function parseVlessSubscription(content) {
  const lines = decodeSubscription(content);
  return lines.map((line, index) => {
    let url;
    try {
      url = new URL(line);
    } catch {
      throw new Error(`Invalid VLESS link on line ${index + 1}`);
    }
    if (url.protocol !== 'vless:') {
      throw new Error(`Only VLESS links are supported (line ${index + 1})`);
    }

    let uuid;
    try {
      uuid = decodeURIComponent(url.username);
    } catch {
      throw new Error(`Invalid VLESS UUID on line ${index + 1}`);
    }
    const port = Number(url.port);
    const server = url.hostname.replace(/^\[|\]$/g, '');
    if (!uuid || !server || !Number.isInteger(port) || port < 1 || port > 65535) {
      throw new Error(`VLESS link is missing a valid UUID, server, or port (line ${index + 1})`);
    }

    const query = url.searchParams;
    const security = (query.get('security') || 'none').toLowerCase();
    const transport = (query.get('type') || query.get('network') || 'tcp').toLowerCase();
    if (!['none', 'tls', 'reality'].includes(security)) {
      throw new Error(`Unsupported VLESS security "${security}" on line ${index + 1}`);
    }
    if (!SUPPORTED_TRANSPORTS.has(transport)) {
      throw new Error(`Unsupported VLESS transport "${transport}" on line ${index + 1}; supported: tcp, ws, grpc`);
    }

    const name = decodeLabel(url.hash.slice(1)) || `VLESS-${index + 1}`;
    const node = {
      name, server, port, uuid, security, transport,
      serverName: query.get('sni') || query.get('servername') || query.get('host') || server,
      fingerprint: query.get('fp') || '',
      flow: query.get('flow') || '',
      alpn: query.get('alpn') ? query.get('alpn').split(',').filter(Boolean) : [],
      path: query.get('path') || '/',
      wsHost: query.get('host') || '',
      serviceName: query.get('serviceName') || query.get('service_name') || '',
      publicKey: query.get('pbk') || query.get('publicKey') || '',
      shortId: query.get('sid') || query.get('shortId') || '',
      insecure: ['1', 'true'].includes((query.get('allowInsecure') || '').toLowerCase()),
    };
    if (security === 'reality' && !node.publicKey) {
      throw new Error(`VLESS Reality link is missing its public key (line ${index + 1})`);
    }
    return node;
  });
}

function clashConfig(nodes) {
  const usNodes = nodes.filter((node) => US_NODE_NAME.test(node.name));
  const hkNodes = nodes.filter((node) => HK_NODE_NAME.test(node.name));
  if (!usNodes.length) {
    throw new Error('No US VLESS nodes matched the AI group; node names must identify US locations');
  }
  if (!hkNodes.length) {
    throw new Error('No Hong Kong VLESS nodes matched the Hong Kong group; node names must identify Hong Kong locations');
  }

  const proxies = nodes.map((node) => {
    const proxy = {
      name: node.name,
      type: 'vless',
      server: node.server,
      port: node.port,
      uuid: node.uuid,
      udp: true,
      network: node.transport,
    };
    if (node.flow) proxy.flow = node.flow;
    if (node.security !== 'none') {
      proxy.tls = true;
      proxy.servername = node.serverName;
      if (node.fingerprint) proxy['client-fingerprint'] = node.fingerprint;
      if (node.alpn.length) proxy.alpn = node.alpn;
      if (node.insecure) proxy['skip-cert-verify'] = true;
    }
    if (node.security === 'reality') {
      proxy['reality-opts'] = { 'public-key': node.publicKey, 'short-id': node.shortId };
    }
    if (node.transport === 'ws') {
      proxy['ws-opts'] = {
        path: node.path,
        ...(node.wsHost ? { headers: { Host: node.wsHost } } : {}),
      };
    } else if (node.transport === 'grpc') {
      proxy['grpc-opts'] = { 'grpc-service-name': node.serviceName };
    }
    return proxy;
  });
  const names = nodes.map((node) => node.name);
  const usNames = usNodes.map((node) => node.name);
  const hkNames = hkNodes.map((node) => node.name);
  const urlTestGroup = (name, proxies) => ({
    name,
    type: 'url-test',
    hidden: true,
    url: 'https://www.gstatic.com/generate_204',
    interval: 200,
    tolerance: 30,
    proxies,
  });
  const provider = (url, path) => ({
    type: 'http',
    behavior: 'classical',
    format: 'text',
    url,
    path: `./ruleset/${path}.list`,
    interval: 86400,
  });
  return `${JSON.stringify({
    proxies,
    'proxy-groups': [
      {
        name: '♻️ 自动选择',
        type: 'select',
        proxies: ['♻️ 自动测速', ...names],
      },
      { name: '✋ 手动选择', type: 'select', proxies: names },
      {
        name: '🤖 AI',
        type: 'select',
        proxies: ['🤖 AI自动测速', ...usNames],
      },
      {
        name: '🇭🇰 香港',
        type: 'select',
        proxies: ['🇭🇰 香港自动测速', ...hkNames],
      },
      {
        name: '🇺🇸 美国',
        type: 'select',
        proxies: ['🇺🇸 美国自动测速', ...usNames],
      },
      urlTestGroup('♻️ 自动测速', names),
      urlTestGroup('🤖 AI自动测速', usNames),
      urlTestGroup('🇭🇰 香港自动测速', hkNames),
      urlTestGroup('🇺🇸 美国自动测速', usNames),
    ],
    'rule-providers': {
      ai: provider('https://raw.githubusercontent.com/ACL4SSR/ACL4SSR/master/Clash/AI.list', 'ai'),
      ads: provider('https://raw.githubusercontent.com/ACL4SSR/ACL4SSR/master/Clash/BanAD.list', 'ads'),
      'ads-program': provider('https://raw.githubusercontent.com/ACL4SSR/ACL4SSR/master/Clash/BanProgramAD.list', 'ads-program'),
      lan: provider('https://raw.githubusercontent.com/ACL4SSR/ACL4SSR/master/Clash/LocalAreaNetwork.list', 'lan'),
      unban: provider('https://raw.githubusercontent.com/ACL4SSR/ACL4SSR/master/Clash/UnBan.list', 'unban'),
      china: provider('https://raw.githubusercontent.com/ACL4SSR/ACL4SSR/master/Clash/ChinaDomain.list', 'china'),
      'china-ip': provider('https://raw.githubusercontent.com/ACL4SSR/ACL4SSR/master/Clash/ChinaIP.list', 'china-ip'),
      microsoft: provider('https://raw.githubusercontent.com/ACL4SSR/ACL4SSR/master/Clash/Microsoft.list', 'microsoft'),
      apple: provider('https://raw.githubusercontent.com/ACL4SSR/ACL4SSR/master/Clash/Apple.list', 'apple'),
      'google-fcm': provider('https://raw.githubusercontent.com/ACL4SSR/ACL4SSR/master/Clash/Ruleset/GoogleFCM.list', 'google-fcm'),
      proxy: provider('https://raw.githubusercontent.com/ACL4SSR/ACL4SSR/master/Clash/ProxyGFWlist.list', 'proxy'),
    },
    rules: [
      'RULE-SET,ai,🤖 AI',
      'DOMAIN-SUFFIX,openai.com,🤖 AI',
      'DOMAIN-SUFFIX,chatgpt.com,🤖 AI',
      'DOMAIN-SUFFIX,anthropic.com,🤖 AI',
      'DOMAIN-SUFFIX,claude.ai,🤖 AI',
      'DOMAIN-SUFFIX,gemini.google.com,🤖 AI',
      'RULE-SET,ads,REJECT',
      'RULE-SET,ads-program,REJECT',
      'RULE-SET,lan,DIRECT',
      'RULE-SET,unban,DIRECT',
      'RULE-SET,china,DIRECT',
      'RULE-SET,china-ip,DIRECT',
      'GEOIP,LAN,DIRECT,no-resolve',
      'GEOIP,CN,DIRECT',
      'RULE-SET,microsoft,♻️ 自动选择',
      'RULE-SET,apple,♻️ 自动选择',
      'RULE-SET,google-fcm,♻️ 自动选择',
      'RULE-SET,proxy,♻️ 自动选择',
      'MATCH,♻️ 自动选择',
    ],
  }, null, 2)}\n`;
}

function singboxConfig(nodes) {
  const outbounds = nodes.map((node) => {
    const outbound = {
      type: 'vless',
      tag: node.name,
      server: node.server,
      server_port: node.port,
      uuid: node.uuid,
    };
    if (node.flow) outbound.flow = node.flow;
    if (node.security !== 'none') {
      outbound.tls = {
        enabled: true,
        server_name: node.serverName,
        ...(node.insecure ? { insecure: true } : {}),
        ...(node.alpn.length ? { alpn: node.alpn } : {}),
        ...(node.fingerprint ? { utls: { enabled: true, fingerprint: node.fingerprint } } : {}),
        ...(node.security === 'reality'
          ? { reality: { enabled: true, public_key: node.publicKey, short_id: node.shortId } }
          : {}),
      };
    }
    if (node.transport === 'ws') {
      outbound.transport = {
        type: 'ws',
        path: node.path,
        ...(node.wsHost ? { headers: { Host: node.wsHost } } : {}),
      };
    } else if (node.transport === 'grpc') {
      outbound.transport = { type: 'grpc', service_name: node.serviceName };
    }
    return outbound;
  });
  const tags = nodes.map((node) => node.name);
  return `${JSON.stringify({
    outbounds: [
      { type: 'selector', tag: '节点选择', outbounds: ['自动选择', ...tags] },
      { type: 'urltest', tag: '自动选择', outbounds: tags, url: 'https://www.gstatic.com/generate_204', interval: '5m' },
      ...outbounds,
      { type: 'direct', tag: 'direct' },
    ],
    route: { final: '节点选择', auto_detect_interface: true },
  }, null, 2)}\n`;
}

module.exports = { parseVlessSubscription, clashConfig, singboxConfig };
