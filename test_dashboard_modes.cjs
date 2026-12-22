const test = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const vm = require('node:vm');

const read = path => readFileSync(path, 'utf8');
const html = read('index.html');
// A UTC date change and year boundary while New York is still on Dec 31.
const now = Date.parse('2027-01-01T02:00:00Z');
class Clock extends Date {
  constructor(...args) { super(...(args.length ? args : [now])); }
  static now() { return now; }
}

function dashboard(config, saved = {}) {
  const requests = [];
  const nodes = {};
  for (const [,tag,id] of html.matchAll(/(<[^>]* id="([^"]+)"[^>]*>)/g)) {
    nodes[id] = {
      hidden: /\bhidden\b/.test(tag), style: {}, value: '',
      addEventListener(name, handler) { this[name] = handler; },
      getBoundingClientRect: () => ({width: 800, height: 300}),
      getContext: () => ({setTransform() {}, clearRect() {}})
    };
  }
  const context = vm.createContext({
    Date: Clock, crypto, URLSearchParams, location: {search: ''},
    window: {}, document: {getElementById: id => nodes[id], querySelector: () => ({}), querySelectorAll: () => []},
    localStorage: {getItem: key => saved[key], setItem() {}, removeItem() {}},
    addEventListener() {}, setInterval() {},
    fetch: async url => { requests.push(url); return {ok:false,json:async()=>({})}; },
    HistoricalArchive: class { async index() { return []; } }
  });
  vm.runInContext(read('config.example.js'), context);
  Object.assign(context.window.ZWAP_CONFIG, config);
  vm.runInContext(read('app.js'), context);
  return {nodes, requests};
}

test('public mode ignores saved live access and only requests past sessions', async () => {
  for (const enableLive of [undefined, false, 'true']) {
    const {nodes, requests} = dashboard({enableLive}, {
      foxchase_exz_live_token:'fixture', foxchase_exz_live_expires:String(now+60000)
    });
    assert.equal(nodes.liveControls.hidden, true);
    assert.equal(nodes.activate.click, undefined);
    assert.equal(nodes.date.max, '2026-12-30');
    requests.length = 0;
    for (const date of ['2026-12-31', '2027-01-01']) {
      nodes.date.value = date;
      await nodes.load.click();
      assert.match(nodes.status.textContent, /before today/);
    }
    assert.deepEqual(requests, []);
    nodes.date.value = '2026-12-30';
    await nodes.load.click();
    assert.equal(requests.length, 1);
    assert.match(requests[0], /session\?date=2026-12-30&offset=/);
    assert.doesNotMatch(requests[0], /live=/);
  }
});

test('explicit live mode still checks authorization before contacting the connector', async () => {
  const {nodes,requests} = dashboard({enableLive:true});
  assert.equal(nodes.liveControls.hidden, false);
  assert.equal(typeof nodes.activate.click, 'function');
  assert.equal(nodes.date.max, '2026-12-31');
  nodes.date.value = nodes.date.max;
  requests.length = 0;
  await nodes.load.click();
  assert.match(nodes.status.textContent, /requires an active/);
  assert.deepEqual(requests, []);
});

test('read-only archive takes precedence over live mode', () => {
  const {nodes, requests} = dashboard({enableLive:true, archives:{A:'/a', B:'/b'}});
  assert.equal(nodes.liveControls.hidden, true);
  assert.equal(nodes.activate.click, undefined);
  assert.equal(nodes.method.value, 'A');
  assert.deepEqual(requests, []);
});
