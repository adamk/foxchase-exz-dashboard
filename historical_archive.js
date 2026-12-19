// Read-only browser adapter for precomputed historical sessions.
class HistoricalArchive {
  constructor(config, method) {
    if (!['A', 'B'].includes(method) || !config[method]) throw Error('Unknown archive');
    this.method = method;
    this.root = config[method];
    this.legacy = config.legacy;
    this.version = config.versionA;
    if (method === 'A' && !this.version) throw Error('Missing A version pin');
  }

  async read(path, limit, hash) {
    const url = new URL(path, location.href);
    if (url.origin !== location.origin) throw Error('Unexpected archive origin');
    const response = await fetch(url, {cache: 'no-store', redirect: 'error'});
    if (!response.ok) throw Error('Archive unavailable');
    const bytes = await response.arrayBuffer();
    if (bytes.byteLength > limit) throw Error('Archive response too large');
    if (hash) {
      const digest = await crypto.subtle.digest('SHA-256', bytes);
      const hex = Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, '0')).join('');
      if (hex !== hash) throw Error('Archive integrity check failed');
    }
    return JSON.parse(new TextDecoder().decode(bytes));
  }

  async index() {
    const index = await this.read(this.root + '/index.json', 2097152);
    if (index.schema !== 2 || index.mode !== 'historical' || !Array.isArray(index.sessions))
      throw Error('Invalid catalog');
    let last = '';
    for (const {date, offsets, manifest} of index.sessions) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date <= last ||
          new Date(date).toISOString().slice(0,10) !== date ||
          !Array.isArray(offsets) || !offsets.length ||
          offsets.some((x,i) => !Number.isInteger(x) || Math.abs(x)>10 || (i && x<=offsets[i-1])) ||
          !/^[a-f0-9]{64}$/.test(manifest.sha256) || manifest.file !== date+'-'+manifest.sha256+'.json')
        throw Error('Invalid catalog entry');
      last = date;
    }
    return index.sessions;
  }

  async load(entry, offset) {
    if (!entry?.offsets.includes(offset) || (this.method === 'A' && (!Number.isInteger(offset) || Math.abs(offset)>4)))
      throw Error('Session or offset unavailable for method ' + this.method);
    const {date, manifest} = entry;
    const session = await this.read(this.root+'/manifests/'+manifest.file, 131072, manifest.sha256);
    if (session.schema !== 2 || session.date !== date || session.regime !== entry.regime ||
        Object.keys(session.offsets).sort((a,b)=>a-b).join() !== entry.offsets.join())
      throw Error('Session identity mismatch');
    const ref = session.offsets[offset];
    const legacy = ref.kind === 'legacy';
    if (!/^[a-f0-9]{64}$/.test(ref.sha256) ||
        (legacy ? this.method !== 'B' || !this.legacy : ref.kind !== 'object') ||
        ref.file !== (legacy ? date+'-'+offset+'-'+ref.sha256.slice(0,16) : ref.sha256)+'.json')
      throw Error('Invalid snapshot reference');
    const root = legacy ? this.legacy : this.root+'/snapshots';
    const {schema, mode, metadata, result} = await this.read(root+'/'+ref.file, 2097152, ref.sha256);
    if (this.method === 'A' ? metadata.method !== this.version :
        (metadata.method && metadata.method === this.version)) throw Error('Method mismatch');
    if (this.method === 'A' && offset !== 0) {
      const strike = ref.strike;
      const symbol = 'SPY'+date.slice(2).replaceAll('-', '')+'C'+String(strike*1000).padStart(8,'0');
      if (!Number.isInteger(strike) || metadata.opening_atm !== strike-offset ||
          result.option_strike !== strike || result.option_symbol !== symbol)
        throw Error('Opening strike mismatch');
    }
    if (schema !== 1 || mode !== 'historical-reconstruction' || metadata.offset !== offset ||
        result.session_date !== date || !ref.symbol || result.option_symbol !== ref.symbol ||
        !Array.isArray(result.series) || !result.series.length || result.series.length !== ref.rows)
      throw Error('Snapshot identity mismatch');
    let last = -Infinity;
    for (const row of result.series) {
      const time = Date.parse(row.timestamp);
      if (!(time > last) || !['option_open','option_high','option_low','option_close','extrinsic']
          .every(k => Number.isFinite(row[k])) || !(row.ex_z === null || Number.isFinite(row.ex_z)))
        throw Error('Invalid observation');
      last = time;
    }
    return result;
  }
}

if (typeof module !== 'undefined') module.exports = HistoricalArchive;
