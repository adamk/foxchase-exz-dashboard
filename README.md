# Foxchase EXZ web dashboard

Review historical SPY call extrinsic-value z-scores by session, strike offset
and market regime. The dashboard opens in historical mode by default.
No Foxchase subscription or activation code is required for historical use.

**[Personal, noncommercial use only](LICENSE).** You may run and modify the dashboard
privately for your own research and investing. Commercial use, redistribution,
and hosting for others require prior written permission from Foxchase Trading LLC.

![Foxchase EXZ dashboard showing SPY call candlesticks above an opening z-score curve rising steeply and then flattening near zero](docs/dashboard.png)

*Simulated example inspired by the September 14, 2026 opening. The z-score rises rapidly from below −6, then flattens near zero.*

**New EXZ Live subscriptions have been discontinued.** The code retains an
[optional live connector](#livecurrent-day-access) for existing authorized setups.

This repository contains the dashboard and data connectors. The calculation
engine and thresholds remain private. Historical datasets are not bundled.

## Choose a data source

- **Read-only archive (recommended for historical review).** Configure a
  compatible archive as described below. Method A is the default. Method B
  preserves the legacy series for comparison. Viewing published snapshots
  requires no Alpaca credentials or local connector.
- **Local historical connector.** Use Python 3.10 or newer and your own
  Alpaca market-data credentials. The historical calculation relay is
  rate-limited and requires no Foxchase token. Basic restricts access to
  the latest 15 minutes of historical data. Availability also depends on
  the feed and contract. Full Basic-plan compatibility is unverified.

See [Alpaca market data plans](https://docs.alpaca.markets/us/docs/about-market-data-api).

## Install the local historical connector

```bash
git clone https://github.com/adamk/foxchase-exz-dashboard.git
cd foxchase-exz-dashboard
python3 --version
cp config.example.js config.js
```

Do not commit `config.js`. It may contain a private live calculation-service
token if you are authorized for live access.

## Configure Alpaca

Export your own keys in the terminal where the local connector will run:

```bash
export APCA_API_KEY_ID="your_alpaca_key"
export APCA_API_SECRET_KEY="your_alpaca_secret"
```

## Privacy and data flow

- Your Alpaca credentials are used only by the local connector. They are not
  placed in browser code or sent to Foxchase Trading.
- Historical bars are downloaded through your own Alpaca account and cached
  locally on your computer. Foxchase Trading does not provide or redistribute
  Alpaca market data.
- For a historical calculation, the client sends only the selected,
  normalized bars over HTTPS to the relay. The public relay does not retain
  raw bars; it returns the derived series to the dashboard.
- The proprietary EXZ calculation engine, thresholds, and decision logic are
  not included in this repository and remain server-side.
- The optional homepage presence counter uses only a browser-generated opaque
  session ID with a short expiry. It does not use or store your IP address,
  Alpaca credentials, account information, or market data. Set `presenceUrl`
  to an empty string in `config.js` to disable the heartbeat.

## Historical mode

The example configuration uses the public, historical-only calculation relay:

```js
computeUrl: 'https://exz-api.foxchasetrading.com/api/public/exz/historical'
```

Historical requests are accepted only for completed sessions, use the bars
downloaded with your own Alpaca credentials, and are rate-limited per anonymous
browser session.

### Historical date and opening ATM

The reference is the selected session's **09:30 Eastern one-minute opening
price**, using unadjusted (`raw`) SPY bars. Current and prior historical SPY
inputs use the same nominal price basis as the option strikes. Today's live
transport retains its existing adjustment convention and stream behavior.

The existing same-session SPY CALL/$1 strike neighborhood is checked against
actual historical option-bar responses. ATM is deterministic, including an
upward choice at an exact half-dollar tie. Offsets remain dollar offsets from
that opening ATM. A missing nearest/requested contract, missing exact opening
bar, malformed symbol or incomplete response fails explicitly; no current
price, later bar or different strike is substituted. The reported available
range is the queried neighborhood with data, not an exhaustive chain listing.

GET-only checks on October 5, 2026 found the earliest verified SPY options
coverage at **January 18, 2024**: January 17 and sampled 2023 sessions returned
no bars, while January 18 same-day and continuing standard contracts returned
data. The date picker uses this observed boundary. Individual contracts/dates
after it can still be missing. Older dates and gaps show an unavailable-data
message and clear the prior historical result. Existing calculation-engine
warm-up behavior remains unchanged when prior option history is empty.

Unversioned disk ATM caches are bypassed for historical loading because they
do not prove their price adjustment/reference. Corrected in-memory snapshots
are reusable only when their reference, date, offset and contract agree.

The browser console and CLI stderr emit `[EXZ Historical ATM]` with the session,
reference timestamp/price, expiration, available strikes, selection and spot
distance. This diagnostic is excluded from calculation requests. Alpaca keys
remain local, and the EXZ calculation engine/formula is unchanged.

## Live/current-day access

Live controls are hidden by default, including after an upgrade with a
previously saved token. If you already have authorization and real-time
SIP and OPRA data access, install `websockets` and `msgpack`. In your
untracked `config.js`, set `enableLive: true` inside `window.ZWAP_CONFIG`,
reload the dashboard and use your existing activation code if prompted.

This setting only enables the interface. The server still checks access.
Archive mode always skips live access. Keep credentials, codes and tokens
out of source control.

After the current-day session is loaded, SIP/OPRA events update a private
incremental calculation session. The dashboard requests a stabilized EXZ
snapshot about every five seconds and displays the selected option quote about
once per second. REST remains bounded to initialization and stream-gap repair.
Historical sessions remain static and are loaded only when selected.

The SPY five-minute rVol panel is part of EXZ Live and is intentionally hidden
from the free historical dashboard. Its displayed live sequence uses normalized
five-minute readings delivered by the Foxchase TradingView alert feed so the
colors match the indicator and Discord alerts. The local connector's Alpaca
calculation remains a fallback when no alert-feed bars are available. Changing
the selected option contract cannot change the rVol series.

## Run locally

For macOS, the one-command launcher starts both local processes and opens the
dashboard automatically. It reuses the existing `~/.foxchase_alpaca_source.env`
file when present; otherwise export your Alpaca keys first:

```bash
./run_exz_local.sh
```

Press **Ctrl-C** in that terminal to stop both processes. The launcher binds
the connector and dashboard to `127.0.0.1`; neither is exposed to the network.

If you prefer to run them separately:

Start the user-side Alpaca connector:

```bash
python3 local_connector.py
```

In a second terminal, serve the dashboard:

```bash
python3 -m http.server 8791 --bind 127.0.0.1
```

Open [http://127.0.0.1:8791/](http://127.0.0.1:8791/) in your browser. Choose a
completed trading date, select ATM or a strike offset, and press **Load
session**. The first request downloads and caches the selected session locally;
later views of the same date and strike are faster.

The local historical view accepts dates before today in Eastern time.

## Files and security

- `index.html` and `app.js`: dashboard UI and chart rendering.
- `historical_archive.js` reads and verifies precomputed snapshots.
- `local_connector.py`, `live_runtime.py`, `live_stream_adapter.py`,
  `alpaca_live_stream.py`, and `zwap_client.py`: local, user-owned Alpaca
  adapter. Quote ticks never populate EXZ bars.
- `config.example.js`: safe configuration template.
- `config.js`: local configuration that may contain a live token; never commit
  or publish it.

This project is for research and visualization, not trade execution. Keep API
credentials, service tokens, and cached market data private, and follow the
terms of your data provider.

### Optional published historical offset metadata

A session-list provider may include `published_offsets`, an array of integer
strike offsets whose historical snapshots have passed that provider's validation
and publication process. The dashboard displays this metadata without changing
the original −10 through +10 selector or fetching additional market data.
Missing or invalid metadata is labeled “not reported”; it never means every
contract is available. Empty metadata means no published offsets. Loading a
selection still follows the existing connector and calculation validation.

This display hint does not grant live access or change live entitlement checks.
It contains no market observations, credentials or deployment configuration.

Focused check: `node test_historical_offsets.cjs`.

## Read-only historical archive

The hosted historical dashboard opens Method A by default. It uses the
opening ATM strike as offset zero and prior regular-session warmup. Select
a published offset from -4 to +4 to view its own contract. Choose Method B
to compare the original archive, including available premarket observations
and historical strike choices. The date follows the selection. An unavailable
session or offset stays unavailable. Neither method substitutes the other.

For a compatible same-origin archive, set only this browser configuration
in your local, untracked `config.js` on HTTPS or localhost. Replace the
version placeholder with the exact Method A identifier from the publisher.

```js
window.ZWAP_CONFIG = {
  archives: {
    A: '/history-a',
    B: '/history-v2',
    versionA: '<publisher version>',
    legacy: '/legacy' // optional root for older Method B snapshots
  }
};
```

The reader uses a version 2 catalog at each root's `index.json`, checks
session manifests and snapshots against their SHA-256 references, and
renders precomputed results. Use `?method=B&date=YYYY-MM-DD` for a dated
comparison. Zoom with the wheel, drag to pan and double-click to reset.
Archive mode skips connector calls, activation and live polling. No data or
calculation service is included. Omit `archives` for the local connector.

## Local stream errors

HTTP 403 during historical initialization means the request was denied.
Check feed permissions and the requested time range. A streaming error 406
means the connection limit was reached.

A failed authentication or subscription handshake, changed subscription
or explicit provider rejection (including 406) stops both feeds. Check the
subscription and other active connections before restarting the connector.
Transport interruptions and slow-client notices (407) after the handshake
retain ordinary gap recovery.

Run the offline transport and browser-adapter checks with pytest, the Python
dependencies (`websockets` and `msgpack`) installed and Node.js 22 or later.

```sh
python3 -m pytest
node test_historical_offsets.cjs
node --test test_historical_archive.cjs test_dashboard_modes.cjs
```
