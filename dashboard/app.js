// Token Radar's dashboard: it reads window.RADAR (written beside this page by main.ts) and
// renders the ranked board, a filterable table, a per-protocol detail view with the model's own
// inputs and the protocol's farm plan, and the token-metadata set for contrast. No network: every
// byte it shows is in data.js. No framework, plain DOM.
(function () {
  'use strict';

  var DATA = window.RADAR;
  if (!DATA) return;

  var state = { q: '', category: 'all', chain: 'all', sort: 'implied', watchlistOnly: false, tab: 'board', selected: null };

  function $(id) { return document.getElementById(id); }

  function el(tag, attrs) {
    var node = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        if (k === 'class') node.className = attrs[k];
        else if (k === 'text') node.textContent = attrs[k];
        else if (k.slice(0, 2) === 'on') node.addEventListener(k.slice(2), attrs[k]);
        else if (attrs[k] !== null && attrs[k] !== undefined) node.setAttribute(k, attrs[k]);
      });
    }
    for (var i = 2; i < arguments.length; i++) {
      var child = arguments[i];
      if (child === null || child === undefined) continue;
      if (Array.isArray(child)) child.forEach(function (c) { if (c) node.appendChild(c); });
      else if (typeof child === 'string') node.appendChild(document.createTextNode(child));
      else node.appendChild(child);
    }
    return node;
  }

  function fmtUsd(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    if (Math.abs(n) >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (Math.abs(n) >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
    if (Math.abs(n) >= 1e3) return '$' + Math.round(n / 1e3) + 'K';
    return '$' + Math.round(n);
  }
  function fmtPct(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    return (n > 0 ? '+' : '') + n.toFixed(2) + '%';
  }
  function fmtAge(days) {
    if (days === null || days === undefined) return 'unknown';
    if (days >= 365) return (days / 365).toFixed(1) + 'y';
    return Math.max(0, Math.round(days)) + 'd';
  }
  function fmtMult(n) { return '×' + n.toFixed(2); }
  function esc(s) { return String(s); }

  // ---- header, stats, footer -------------------------------------------------
  $('asof').textContent = 'Snapshot ' + DATA.as_of + ' · ' + DATA.board_size + ' protocols ranked · model ' + DATA.model_version;

  var implied = DATA.rows.map(function (r) { return r.implied_value_usd; }).sort(function (a, b) { return a - b; });
  var median = implied.length ? implied[Math.floor(implied.length / 2)] : 0;
  var total = implied.reduce(function (a, b) { return a + b; }, 0);
  var topCat = {};
  DATA.rows.forEach(function (r) { var c = r.category || 'Uncategorised'; topCat[c] = (topCat[c] || 0) + 1; });
  var topCatName = Object.keys(topCat).sort(function (a, b) { return topCat[b] - topCat[a]; })[0];
  [
    ['Board', String(DATA.board_size)],
    ['Watchlist', String(DATA.watchlist_size)],
    ['Early finds', String(DATA.early_size)],
    ['Median implied', fmtUsd(median)],
    ['Total implied', fmtUsd(total)],
    ['Biggest category', topCatName + ' (' + topCat[topCatName] + ')'],
  ].forEach(function (s) {
    $('stats').appendChild(el('div', { class: 'stat' }, el('b', { text: s[1] }), el('span', { text: s[0] })));
  });
  $('src').textContent = 'Source: ' + DATA.source + '. Figures are the snapshot’s own; the ranking is this dashboard’s model, stated under “How it ranks”.';

  // ---- filter controls --------------------------------------------------------
  var cats = Array.from(new Set(DATA.rows.map(function (r) { return r.category || 'Uncategorised'; }))).sort();
  cats.forEach(function (c) { $('category').appendChild(el('option', { value: c, text: c })); });
  var chains = Array.from(new Set(DATA.rows.reduce(function (a, r) { return a.concat(r.chains); }, []))).sort();
  chains.forEach(function (c) { $('chain').appendChild(el('option', { value: c, text: c })); });

  function filtered() {
    var q = state.q.trim().toLowerCase();
    var rows = DATA.rows.filter(function (r) {
      if (state.watchlistOnly && !r.watchlist) return false;
      if (state.category !== 'all' && (r.category || 'Uncategorised') !== state.category) return false;
      if (state.chain !== 'all' && r.chains.indexOf(state.chain) === -1) return false;
      if (q && r.name.toLowerCase().indexOf(q) === -1 && r.slug.toLowerCase().indexOf(q) === -1) return false;
      return true;
    });
    var by = {
      implied: function (a, b) { return a.rank - b.rank; },
      tvl: function (a, b) { return b.tvl_usd - a.tvl_usd; },
      growth: function (a, b) { return (b.change_7d || 0) - (a.change_7d || 0); },
      age: function (a, b) { return (b.age_days || 0) - (a.age_days || 0); },
      name: function (a, b) { return a.name < b.name ? -1 : a.name > b.name ? 1 : 0; },
    }[state.sort];
    return rows.slice().sort(by);
  }

  // ---- board table ------------------------------------------------------------
  function renderBoard() {
    var rows = filtered();
    var body = $('rows');
    body.textContent = '';
    $('count').textContent = rows.length + ' of ' + DATA.board_size + ' protocols' +
      (state.watchlistOnly ? ' · watchlist only' : '') +
      (state.category !== 'all' ? ' · ' + state.category : '') +
      (state.chain !== 'all' ? ' · ' + state.chain : '') +
      (state.q ? ' · matching “' + state.q + '”' : '');
    if (rows.length === 0) {
      body.appendChild(el('tr', {}, el('td', { colspan: '8', class: 'empty', text: 'No protocol matches these filters.' })));
      return;
    }
    rows.forEach(function (r) {
      var nameCell = el('td', {},
        el('span', { class: 'name', text: r.name + ' ' }),
        el('span', { class: 'slug', text: r.slug }),
        r.watchlist ? el('span', { class: 'badge', text: 'WATCHLIST' }) : null);
      var chainText = r.chains.length === 0 ? '—' : r.chains.slice(0, 3).join(', ') + (r.chains.length > 3 ? ' +' + (r.chains.length - 3) : '');
      var change = el('td', { class: 'num ' + (r.change_7d === null ? '' : r.change_7d >= 0 ? 'pos' : 'neg'), text: fmtPct(r.change_7d) });
      var tr = el('tr', { 'data-slug': r.slug, onclick: function () { select(r.slug, true); } },
        el('td', { class: 'num rank', text: String(r.rank) }),
        nameCell,
        el('td', { text: r.category || '—' }),
        el('td', { text: chainText }),
        el('td', { class: 'num', text: fmtUsd(r.tvl_usd) }),
        change,
        el('td', { class: 'num', text: fmtAge(r.age_days) }),
        el('td', { class: 'num val', text: fmtUsd(r.implied_value_usd) }));
      if (state.selected === r.slug) tr.className = 'selected';
      body.appendChild(tr);
    });
  }

  // ---- detail view ------------------------------------------------------------
  function bar(label, valueText, frac) {
    var pct = Math.max(2, Math.min(100, Math.round(frac * 100)));
    return el('div', { class: 'bar' },
      el('span', { text: label }),
      el('span', { class: 'track' }, el('span', { class: 'fill', style: 'width:' + pct + '%;display:block' })),
      el('span', { class: 'num', text: valueText }));
  }

  function renderDetail() {
    var panel = $('detail');
    var row = DATA.rows.find(function (r) { return r.slug === state.selected; });
    if (!row) { panel.hidden = true; panel.textContent = ''; return; }
    var m = DATA.model;
    var base = row.tvl_usd * m.base_multiple;
    panel.textContent = '';
    panel.hidden = false;
    panel.appendChild(el('h2', { text: '#' + row.rank + ' · ' + row.name }));
    panel.appendChild(el('p', { class: 'sub', text: row.slug + ' · ' + (row.category || 'Uncategorised') + ' · ' +
      row.chains.join(', ') + (row.watchlist ? ' · on the watchlist' : ' · below the watchlist floor') +
      ' · records no token' }));
    var facts = el('div', { class: 'facts' });
    [['TVL', fmtUsd(row.tvl_usd)], ['7-day change', fmtPct(row.change_7d)], ['Days since listing', fmtAge(row.age_days)],
     ['Listed', row.listed_at || 'unknown'], ['Implied value', fmtUsd(row.implied_value_usd)]].forEach(function (f) {
      facts.appendChild(el('div', {}, el('b', { text: f[1] }), el('span', { text: f[0] })));
    });
    panel.appendChild(facts);
    var bd = el('div', { class: 'breakdown' });
    bd.appendChild(el('h3', { text: 'Why this value — model ' + DATA.model_version }));
    bd.appendChild(bar('Base · TVL × ' + m.base_multiple, fmtUsd(base), Math.min(1, Math.log10(base + 1) / 10)));
    bd.appendChild(bar('Growth ×', fmtMult(row.growth_multiplier), (row.growth_multiplier - 0.6) / 1.0));
    bd.appendChild(bar('Maturity ×', fmtMult(row.maturity_multiplier), row.maturity_multiplier));
    bd.appendChild(bar('Breadth ×', fmtMult(row.breadth_multiplier), (row.breadth_multiplier - 1) / 0.12));
    bd.appendChild(bar('Implied value', fmtUsd(row.implied_value_usd), Math.min(1, Math.log10(row.implied_value_usd + 1) / 10)));
    panel.appendChild(bd);
    var farm = el('div', { class: 'farm' });
    farm.appendChild(el('h3', { text: 'How to farm it — 7 steps' }));
    var ol = el('ol', {});
    row.farm_steps.forEach(function (s) { ol.appendChild(el('li', { text: s })); });
    farm.appendChild(ol);
    panel.appendChild(farm);
  }

  function select(slug, push) {
    state.selected = slug;
    if (push && location.hash !== '#/p/' + slug) location.hash = '#/p/' + slug;
    renderBoard();
    renderDetail();
    if (slug) $('detail').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }

  // ---- token-metadata view ------------------------------------------------------
  function renderLive() {
    var body = $('live-rows');
    body.textContent = '';
    DATA.live.forEach(function (r) {
      body.appendChild(el('tr', {},
        el('td', {}, el('span', { class: 'name', text: r.name + ' ' }), el('span', { class: 'slug', text: r.slug })),
        el('td', { text: r.category || '—' }),
        el('td', { text: r.chains.slice(0, 3).join(', ') || '—' }),
        el('td', { class: 'num', text: fmtUsd(r.tvl_usd) }),
        el('td', { class: 'num', text: fmtUsd(r.mcap_usd) }),
        el('td', { class: 'num ' + (r.change_7d === null ? '' : r.change_7d >= 0 ? 'pos' : 'neg'), text: fmtPct(r.change_7d) })));
    });
  }

  // ---- model view ---------------------------------------------------------------
  function renderModel() {
    var m = DATA.model;
    var card = $('modelcard');
    card.textContent = '';
    card.appendChild(el('h2', { text: 'How the board ranks — model ' + DATA.model_version }));
    card.appendChild(el('p', { text: 'Implied value comes only from the snapshot’s own figures. The same arithmetic scores every row; no protocol name is ever special-cased.' }));
    card.appendChild(el('code', { text:
      'base       = TVL × ' + m.base_multiple + '\n' +
      'growth     = clamp(7-day change, ' + m.growth_floor + ', ' + m.growth_cap + ') %  (missing: 0)\n' +
      'growth ×   = 1 + (growth / 100) × ' + m.growth_weight + '\n' +
      'maturity × = ' + m.maturity_floor + ' + ' + m.maturity_range + ' × min(age, ' + m.maturity_days + 'd) / ' + m.maturity_days + 'd  (age unknown: ' + m.unknown_age_days + 'd)\n' +
      'breadth ×  = 1 + min(chains − 1, ' + m.max_chain_bonus_count + ') × ' + m.chain_bonus + '\n' +
      'implied    = max(1, round(base × growth × maturity × breadth))' }));
    card.appendChild(el('p', { text: 'TVL is the size of the prize, growth is its direction, maturity is days since the snapshot’s listing date, capped at ' + m.maturity_days + ' days, and breadth is how many distinct chains it already reaches. “Days since listing” is not how long the protocol has operated: the listing date is when the snapshot first recorded it. When the listing date is missing, the model assumes ' + m.unknown_age_days + ' days, and the detail view shows the age as unknown. The board carries all ' + DATA.watchlist_size + ' watchlist slugs plus ' + DATA.early_size + ' further pre-token protocols by TVL, leaving out exchanges, bridges, liquid-staking and restaking wrappers, versioned pools and exchange-branded products — products of tokens that already trade.' }));
    card.appendChild(el('p', { text: 'Sensitivity: the ranking is dominated by TVL, which spans orders of magnitude, so the growth, maturity and breadth multipliers move rows only a little. The 7-day change is a single noisy week — a short spike can lift a row and a short dip can sink one — so treat it as direction, not a forecast. The base multiple (' + m.base_multiple + ') is a scale assumption, not a measured valuation.' }));
    card.appendChild(el('p', { text: 'A farm plan is derived from each protocol’s own record — its category, chains, TVL and age — and states what to do, what it costs and how long it takes. Nothing here is a promise that a token will launch.' }));
  }

  // ---- tabs + controls -----------------------------------------------------------
  function showTab(tab) {
    state.tab = tab;
    $('tab-board').className = 'tab' + (tab === 'board' ? ' active' : '');
    $('tab-live').className = 'tab' + (tab === 'live' ? ' active' : '');
    $('tab-model').className = 'tab' + (tab === 'model' ? ' active' : '');
    $('view-board').hidden = tab !== 'board';
    $('view-live').hidden = tab !== 'live';
    $('view-model').hidden = tab !== 'model';
    $('toolbar').style.display = tab === 'board' ? '' : 'none';
    if (tab === 'live') renderLive();
    if (tab === 'model') renderModel();
  }
  $('tab-board').addEventListener('click', function () { showTab('board'); });
  $('tab-live').addEventListener('click', function () { showTab('live'); });
  $('tab-model').addEventListener('click', function () { showTab('model'); });

  $('q').addEventListener('input', function (e) { state.q = e.target.value; renderBoard(); });
  $('category').addEventListener('change', function (e) { state.category = e.target.value; renderBoard(); });
  $('chain').addEventListener('change', function (e) { state.chain = e.target.value; renderBoard(); });
  $('sort').addEventListener('change', function (e) { state.sort = e.target.value; renderBoard(); });
  $('watchlist-only').addEventListener('change', function (e) { state.watchlistOnly = e.target.checked; renderBoard(); });

  window.addEventListener('hashchange', function () {
    var match = location.hash.match(/^#\/p\/([a-z0-9-]+)$/);
    state.selected = match ? match[1] : null;
    renderBoard();
    renderDetail();
  });

  renderBoard();
  var initial = location.hash.match(/^#\/p\/([a-z0-9-]+)$/);
  if (initial) { state.selected = initial[1]; renderDetail(); }
})();
