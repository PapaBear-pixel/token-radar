// Token Radar's dashboard. It reads window.RADAR (written beside dashboard/ by
// main.ts) and renders the ranked board, a filterable table, a per-protocol
// detail view with the model's own inputs and the protocol's farm plan, a live
// token view, and a model sandbox. No network: every byte it shows is in data.js.
(function () {
  'use strict';

  var DATA = window.RADAR;
  if (!DATA) return;
  var app = document.getElementById('board');
  var state = {
    q: '', category: 'all', chain: 'all', minTvl: 0, watchlistOnly: false,
    sort: 'implied', dir: -1, selected: null, tab: 'board', showAll: false,
    growthWeight: DATA.model.growth_weight, maturityRange: DATA.model.maturity_range,
  };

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
  function fmtMult(n) { return n.toFixed(2) + 'x'; }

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

  // The model in one function: the page recomputes a row from the snapshot
  // figures and checks the number board.json carries, so the page's code and
  // the board's data are visibly the same arithmetic.
  function impliedOf(row, gw, mr) {
    var growth = Math.min(DATA.model.growth_cap, Math.max(DATA.model.growth_floor, row.change_7d === null ? 0 : row.change_7d));
    var growthMult = 1 + (growth / 100) * gw;
    var age = row.age_days === null ? DATA.model.unknown_age_days : row.age_days;
    var maturity = DATA.model.maturity_floor + (Math.min(Math.max(age, 0), DATA.model.maturity_days) / DATA.model.maturity_days) * mr;
    return Math.max(1, Math.round(row.tvl_usd * row.category_multiple * row.size_taper * growthMult * maturity * row.chain_multiplier));
  }

  function riskFlags(row) {
    var flags = [];
    if (row.change_7d !== null && row.change_7d > DATA.model.growth_cap) flags.push('Extreme 7-day growth: TVL up ' + Math.round(row.change_7d) + '% in a week, capped at +' + DATA.model.growth_cap + '% by the model');
    if (row.change_7d !== null && row.change_7d < -20) flags.push('TVL down more than 20% in 7 days');
    if (row.age_days !== null && row.age_days < 180) flags.push('Young record: tracked under 180 days');
    if (row.age_days === null) flags.push('Age unknown: no listed date in the snapshot');
    if (row.chains.length <= 1) flags.push('Single chain: all TVL on one chain');
    var c = (row.category || '').toLowerCase();
    if (c.indexOf('bridge') !== -1) flags.push('Bridge exposure');
    if (c.indexOf('staking') !== -1 || c.indexOf('restak') !== -1) flags.push('Staking exposure');
    if (c.indexOf('leveraged') !== -1 || c.indexOf('perpetual') !== -1 || c.indexOf('derivative') !== -1) flags.push('Leverage exposure: a position here can be liquidated');
    return flags;
  }

  function categories() {
    var seen = {};
    DATA.rows.forEach(function (r) { if (r.category) seen[r.category] = true; });
    return Object.keys(seen).sort();
  }
  function chains() {
    var seen = {};
    DATA.rows.forEach(function (r) { r.chains.forEach(function (c) { seen[c] = true; }); });
    return Object.keys(seen).sort();
  }

  function filteredRows() {
    var q = state.q.trim().toLowerCase();
    var rows = DATA.rows.filter(function (r) {
      if (state.watchlistOnly && DATA.watchlist.indexOf(r.slug) === -1) return false;
      if (state.category !== 'all' && r.category !== state.category) return false;
      if (state.chain !== 'all' && r.chains.indexOf(state.chain) === -1) return false;
      if (r.tvl_usd < state.minTvl) return false;
      if (q && r.name.toLowerCase().indexOf(q) === -1 && r.slug.indexOf(q) === -1) return false;
      return true;
    });
    var key = state.sort;
    rows.sort(function (a, b) {
      var av = key === 'implied' ? a.implied_value_usd : key === 'tvl' ? a.tvl_usd : key === 'growth' ? (a.change_7d === null ? -9999 : a.change_7d) : key === 'age' ? (a.age_days === null ? -1 : a.age_days) : a.signal_score;
      var bv = key === 'implied' ? b.implied_value_usd : key === 'tvl' ? b.tvl_usd : key === 'growth' ? (b.change_7d === null ? -9999 : b.change_7d) : key === 'age' ? (b.age_days === null ? -1 : b.age_days) : b.signal_score;
      return (av - bv) * state.dir;
    });
    return rows;
  }

  function renderTable(rows) {
    var table = el('table', null);
    var head = el('thead', null, el('tr', null,
      el('th', { text: '#', 'data-sort': 'implied' }),
      el('th', { text: 'Protocol', 'data-sort': 'implied' }),
      el('th', { text: 'Category', 'data-sort': 'implied', class: 'hide-m' }),
      el('th', { text: 'Chains', class: 'hide-m' }),
      el('th', { text: 'TVL', class: 'num', 'data-sort': 'tvl' }),
      el('th', { text: '7d', class: 'num', 'data-sort': 'growth' }),
      el('th', { text: 'Age', class: 'num hide-m', 'data-sort': 'age' }),
      el('th', { text: 'Implied value', class: 'num', 'data-sort': 'implied' }),
      el('th', { text: 'Signal', class: 'num', 'data-sort': 'signal' })));
    head.querySelectorAll('th[data-sort]').forEach(function (th) {
      th.addEventListener('click', function () {
        var k = th.getAttribute('data-sort');
        if (state.sort === k) state.dir = -state.dir; else { state.sort = k; state.dir = -1; }
        render();
      });
    });
    table.appendChild(head);
    var body = el('tbody', null);
    if (rows.length === 0) {
      body.appendChild(el('tr', null, el('td', { colspan: '9', class: 'empty', text: 'No protocol matches this filter.' })));
    }
    rows.slice(0, state.showAll ? rows.length : 100).forEach(function (r) {
      var tr = el('tr', { class: state.selected === r.slug ? 'sel' : null, onclick: function () { state.selected = r.slug; render(); } });
      tr.appendChild(el('td', { class: 'rank', text: String(r.rank) }));
      tr.appendChild(el('td', null,
        el('div', { class: 'name', text: r.name }),
        el('div', { class: 'slug', text: r.slug })));
      tr.appendChild(el('td', { class: 'hide-m', text: r.category || '—' }));
      tr.appendChild(el('td', { class: 'hide-m', text: r.chains.slice(0, 2).join(', ') + (r.chains.length > 2 ? ' +' + (r.chains.length - 2) : '') }));
      tr.appendChild(el('td', { class: 'num', text: fmtUsd(r.tvl_usd) }));
      var chg = el('td', { class: 'num ' + (r.change_7d !== null && r.change_7d >= 0 ? 'up' : 'down'), text: fmtPct(r.change_7d) });
      tr.appendChild(chg);
      tr.appendChild(el('td', { class: 'num hide-m', text: fmtAge(r.age_days) }));
      tr.appendChild(el('td', { class: 'num' },
        el('div', { text: fmtUsd(r.implied_value_usd) }),
        el('div', { class: 'subnum', text: (r.implied_value_usd / r.tvl_usd * 100).toFixed(1) + '% of TVL' })));
      tr.appendChild(el('td', { class: 'num' }, el('span', { class: 'tier tier-' + r.tier, text: r.tier + ' ' + r.signal_score })));
      body.appendChild(tr);
    });
    table.appendChild(body);
    return table;
  }

  // The board's median implied value and a row's place inside its category,
  // so the detail view can say how this protocol compares, not just its rank.
  function medianImplied() {
    var vals = DATA.rows.map(function (r) { return r.implied_value_usd; }).sort(function (a, b) { return a - b; });
    return (vals[Math.floor((vals.length - 1) / 2)] + vals[Math.ceil((vals.length - 1) / 2)]) / 2;
  }
  function categoryPlace(row) {
    var same = DATA.rows.filter(function (r) { return r.category === row.category; });
    var ahead = same.filter(function (r) { return r.implied_value_usd > row.implied_value_usd; }).length;
    return { place: ahead + 1, of: same.length };
  }

  // A farm step is one string ending in " Cost: X. Time: Y." — split the
  // cost and time out so they read as a line of their own, not buried prose.
  function splitStep(s) {
    var m = s.match(/^(.*) Cost: ([^.]+)\. Time: ([^.]+)\.$/);
    if (!m) return { text: s, cost: null, time: null };
    return { text: m[1], cost: m[2], time: m[3] };
  }

  function renderDetail() {
    var row = null;
    DATA.rows.forEach(function (r) { if (r.slug === state.selected) row = r; });
    if (!row) return el('p', { class: 'note', text: 'Select a protocol in the board to see its model breakdown and farm plan.' });
    var flags = riskFlags(row);
    var place = categoryPlace(row);
    var med = medianImplied();
    var chips = el('div', { class: 'chips' },
      el('span', { class: 'chip', text: row.category || 'No category' }),
      el('span', { class: 'chip', text: row.chains.slice(0, 2).join(' · ') + (row.chains.length > 2 ? ' · +' + (row.chains.length - 2) : '') }),
      el('span', { class: 'chip', text: 'TVL ' + fmtUsd(row.tvl_usd) }),
      el('span', { class: 'chip ' + (row.change_7d !== null && row.change_7d >= 0 ? 'up' : 'down'), text: '7d ' + fmtPct(row.change_7d) }),
      el('span', { class: 'chip', text: 'tracked ' + fmtAge(row.age_days) }),
      el('span', { class: 'chip tier tier-' + row.tier, text: row.tier + ' ' + row.signal_score }));
    var breakdown = el('table', { class: 'breakdown' });
    var bbody = el('tbody', null);
    bbody.appendChild(el('tr', null, el('th', { text: 'Step' }), el('th', { class: 'num', text: 'Multiplier' }), el('th', { class: 'num', text: 'Running value' })));
    var running = row.tvl_usd;
    var multRows = [
      ['Category multiple (' + (row.category || 'no category') + ', median mcap/TVL of tokened peers)', row.category_multiple],
      ['Size taper', row.size_taper],
      ['Growth multiplier (' + fmtPct(row.change_7d) + ' in 7 days)', row.growth_multiplier],
      ['Maturity multiplier (' + fmtAge(row.age_days) + ' with no token)', row.maturity_multiplier],
      ['Chain multiplier (' + row.chains.length + ' chain' + (row.chains.length === 1 ? '' : 's') + ')', row.chain_multiplier],
    ];
    bbody.appendChild(el('tr', null, el('td', { text: 'TVL' }), el('td', { class: 'num', text: '—' }), el('td', { class: 'num', text: fmtUsd(running) })));
    multRows.forEach(function (pair, i) {
      // The multipliers are stored rounded to 4 decimals, so the running
      // product can sit a hair off the board's implied value; the last step
      // lands on the stored value, which is the authoritative one.
      running = i === multRows.length - 1 ? row.implied_value_usd : Math.round(running * pair[1]);
      bbody.appendChild(el('tr', null, el('td', { text: pair[0] }), el('td', { class: 'num', text: fmtMult(pair[1]) }), el('td', { class: 'num', text: fmtUsd(running) })));
    });
    bbody.appendChild(el('tr', { class: 'total' }, el('td', { text: 'Implied launch value' }), el('td', { class: 'num', text: '' }), el('td', { class: 'num', text: fmtUsd(row.implied_value_usd) })));
    breakdown.appendChild(bbody);
    var farm = el('ol', { class: 'farm' });
    row.farm_steps.forEach(function (s) {
      var part = splitStep(s);
      var li = el('li', null, document.createTextNode(part.text));
      if (part.cost !== null) li.appendChild(el('div', { class: 'farmmeta', text: 'Cost: ' + part.cost + ' · Time: ' + part.time }));
      farm.appendChild(li);
    });
    var flagsEl = flags.length
      ? el('ul', { class: 'flags' }, flags.map(function (f) { return el('li', { text: f }); }))
      : el('ul', { class: 'flags' }, [el('li', { class: 'ok', text: 'No risk flags on this record' })]);
    return el('section', { class: 'detail' },
      el('h2', null, row.name + ' ', el('span', { text: '#' + row.rank + ' · ' + row.slug })),
      chips,
      el('p', { class: 'context', text: 'Rank #' + row.rank + ' of ' + DATA.board_size + ' · implied value ' + (row.implied_value_usd / med).toFixed(1) + '× the board median (' + fmtUsd(med) + ') · #' + place.place + ' of ' + place.of + ' in ' + (row.category || 'its category') }),
      flagsEl,
      el('h3', { text: 'Why this value — the model, step by step' }),
      breakdown,
      el('p', { class: 'note', text: 'Recomputed in this page from the same figures: ' + fmtUsd(impliedOf(row, DATA.model.growth_weight, DATA.model.maturity_range)) + ' at the default weights. Implied value is a model estimate, not a prediction that a token will launch.' }),
      el('h3', { text: 'Farm plan — 7 steps' }),
      farm);
  }

  function renderLive() {
    var table = el('table', null);
    var head = el('thead', null, el('tr', null,
      el('th', { text: 'Protocol' }), el('th', { text: 'Category', class: 'hide-m' }),
      el('th', { text: 'TVL', class: 'num' }), el('th', { text: 'Market cap', class: 'num' }),
      el('th', { text: 'mcap / TVL', class: 'num' }), el('th', { text: '7d', class: 'num' })));
    table.appendChild(head);
    var body = el('tbody', null);
    DATA.live.forEach(function (r) {
      body.appendChild(el('tr', null,
        el('td', null, el('div', { class: 'name', text: r.name }), el('div', { class: 'slug', text: r.slug })),
        el('td', { class: 'hide-m', text: r.category || '—' }),
        el('td', { class: 'num', text: fmtUsd(r.tvl_usd) }),
        el('td', { class: 'num', text: fmtUsd(r.mcap_usd) }),
        el('td', { class: 'num', text: r.mcap_usd && r.tvl_usd ? (r.mcap_usd / r.tvl_usd).toFixed(2) + 'x' : 'n/a' }),
        el('td', { class: 'num ' + (r.change_7d !== null && r.change_7d >= 0 ? 'up' : 'down'), text: fmtPct(r.change_7d) })));
    });
    table.appendChild(body);
    return el('div', null,
      el('p', { class: 'count', text: 'These protocols already trade, so the board shows the market’s own value for them — never a model’s. They are the peers the category multiples are priced from.' }),
      table);
  }

  function renderSandbox() {
    var wrap = el('div', { class: 'sandbox' });
    wrap.appendChild(el('p', { class: 'count', text: 'Move a weight and the board re-ranks live from the same snapshot figures. The submitted board.json uses the defaults: growth weight ' + DATA.model.growth_weight + ', maturity range ' + DATA.model.maturity_range + '.' }));
    var gwLabel = el('label', { text: 'Growth weight' });
    var gwOut = el('output', { text: state.growthWeight.toFixed(2) });
    var gw = el('input', { type: 'range', min: '0', max: '1.5', step: '0.05', value: String(state.growthWeight), oninput: function (e) { state.growthWeight = parseFloat(e.target.value); gwOut.textContent = state.growthWeight.toFixed(2); render(); } });
    gwLabel.appendChild(gwOut);
    wrap.appendChild(gwLabel); wrap.appendChild(gw);
    var mrLabel = el('label', { text: 'Maturity range' });
    var mrOut = el('output', { text: state.maturityRange.toFixed(2) });
    var mr = el('input', { type: 'range', min: '0', max: '0.8', step: '0.05', value: String(state.maturityRange), oninput: function (e) { state.maturityRange = parseFloat(e.target.value); mrOut.textContent = state.maturityRange.toFixed(2); render(); } });
    mrLabel.appendChild(mrOut);
    wrap.appendChild(mrLabel); wrap.appendChild(mr);
    wrap.appendChild(el('button', { class: 'tab', text: 'Reset to defaults', onclick: function () { state.growthWeight = DATA.model.growth_weight; state.maturityRange = DATA.model.maturity_range; render(); } }));
    var rescored = DATA.rows.map(function (r) { return { row: r, value: impliedOf(r, state.growthWeight, state.maturityRange) }; });
    rescored.sort(function (a, b) { return b.value - a.value; });
    var table = el('table', null);
    var head = el('thead', null, el('tr', null,
      el('th', { text: 'New rank' }), el('th', { text: 'Protocol' }), el('th', { text: 'Was', class: 'num' }),
      el('th', { text: 'Implied value now', class: 'num' })));
    table.appendChild(head);
    var body = el('tbody', null);
    rescored.slice(0, 10).forEach(function (item, i) {
      body.appendChild(el('tr', null,
        el('td', { class: 'rank', text: String(i + 1) }),
        el('td', null, el('div', { class: 'name', text: item.row.name }), el('div', { class: 'slug', text: item.row.slug })),
        el('td', { class: 'num', text: '#' + item.row.rank }),
        el('td', { class: 'num', text: fmtUsd(item.value) })));
    });
    table.appendChild(body);
    wrap.appendChild(el('h3', { text: 'Top 10 at these weights' }));
    wrap.appendChild(table);
    return wrap;
  }

  function render() {
    app.setAttribute('aria-busy', 'false');
    app.textContent = '';
    var wrap = el('div', { class: 'wrap' });
    wrap.appendChild(el('header', null,
      el('h1', null, 'Token Radar', el('span', { text: ' — the pre-token board' })),
      el('p', { class: 'sub', text: 'Every protocol in the sealed snapshot that records no token, ranked by what its launch would be worth if its record stayed as it is. Snapshot ' + DATA.as_of + ' · ' + DATA.source + '.' })));
    var stats = el('div', { class: 'stats' });
    [
      [String(DATA.board_size), 'protocols ranked'],
      [String(DATA.watchlist_size), 'on the watchlist'],
      [String(DATA.early_size), 'early, below the floor'],
      [String(DATA.excluded_count), 'excluded as wrapped / staked / bridged'],
      [fmtUsd(DATA.rows[0].implied_value_usd), 'top implied value'],
    ].forEach(function (pair) {
      stats.appendChild(el('div', { class: 'stat' }, el('b', { text: pair[0] }), el('span', { text: pair[1] })));
    });
    wrap.appendChild(stats);
    wrap.appendChild(el('p', { class: 'model-note' },
      el('b', { text: 'Model ' + DATA.model_version + ': ' }),
      'implied value = TVL × category multiple × size taper × growth × maturity × chains. ',
      'The category multiple is the median market-cap / TVL of the tokened protocols in the same category (at least 3 peers, else the market-wide median ' + DATA.global_multiple.toFixed(3) + '), clamped to 0.05–0.80. ',
      'Growth is the 7-day TVL change clamped to −80%…+100% at weight 0.8; maturity runs 0.55–1.15 over up to 1,460 days; chains add 2% each up to 5. ',
      'Wrapped, staked and bridged products are excluded before ranking, and no protocol name is ever special-cased. Implied values are model estimates, not predictions of a launch.'));
    var tabs = el('div', { class: 'tabs' });
    [['board', 'Ranked board'], ['live', 'Live tokens'], ['sandbox', 'Model sandbox']].forEach(function (t) {
      tabs.appendChild(el('button', {
        class: 'tab', 'aria-selected': state.tab === t[0] ? 'true' : 'false', text: t[1],
        onclick: function () { state.tab = t[0]; render(); },
      }));
    });
    wrap.appendChild(tabs);

    if (state.tab === 'board') {
      var controls = el('div', { class: 'controls' });
      var search = el('input', { type: 'search', placeholder: 'Search name or slug…', value: state.q, 'aria-label': 'Search protocols' });
      search.addEventListener('input', function (e) { state.q = e.target.value; render(); });
      controls.appendChild(search);
      var catSel = el('select', { 'aria-label': 'Filter by category' });
      catSel.appendChild(el('option', { value: 'all', text: 'All categories' }));
      categories().forEach(function (c) { catSel.appendChild(el('option', { value: c, text: c })); });
      catSel.value = state.category;
      catSel.addEventListener('change', function (e) { state.category = e.target.value; render(); });
      controls.appendChild(catSel);
      var chainSel = el('select', { 'aria-label': 'Filter by chain' });
      chainSel.appendChild(el('option', { value: 'all', text: 'All chains' }));
      chains().forEach(function (c) { chainSel.appendChild(el('option', { value: c, text: c })); });
      chainSel.value = state.chain;
      chainSel.addEventListener('change', function (e) { state.chain = e.target.value; render(); });
      controls.appendChild(chainSel);
      var tvlSel = el('select', { 'aria-label': 'Minimum TVL' });
      [[0, 'Any TVL'], [50000000, 'TVL $50M+'], [100000000, 'TVL $100M+'], [500000000, 'TVL $500M+'], [1000000000, 'TVL $1B+']].forEach(function (o) {
        tvlSel.appendChild(el('option', { value: String(o[0]), text: o[1] }));
      });
      tvlSel.value = String(state.minTvl);
      tvlSel.addEventListener('change', function (e) { state.minTvl = parseInt(e.target.value, 10); render(); });
      controls.appendChild(tvlSel);
      var wlLabel = el('label', null, 'Watchlist only ');
      var wlBox = el('input', { type: 'checkbox', checked: state.watchlistOnly ? true : null });
      wlBox.addEventListener('change', function (e) { state.watchlistOnly = e.target.checked; render(); });
      wlLabel.insertBefore(wlBox, wlLabel.firstChild);
      controls.appendChild(wlLabel);
      wrap.appendChild(controls);
      var rows = filteredRows();
      var shown = state.showAll ? rows.length : Math.min(rows.length, 100);
      var countLine = el('p', { class: 'count', text: 'Showing ' + shown + ' of ' + rows.length + ' matching protocols · ' + DATA.board_size + ' ranked in all · sorted by ' + state.sort + '.' });
      if (rows.length > 100) {
        countLine.appendChild(document.createTextNode(' '));
        countLine.appendChild(el('button', { class: 'linkbtn', text: state.showAll ? 'Show top 100' : 'Show all ' + rows.length, onclick: function () { state.showAll = !state.showAll; render(); } }));
      }
      wrap.appendChild(countLine);
      wrap.appendChild(renderTable(rows));
      wrap.appendChild(renderDetail());
    } else if (state.tab === 'live') {
      wrap.appendChild(renderLive());
    } else {
      wrap.appendChild(renderSandbox());
    }
    wrap.appendChild(el('p', { class: 'note', text: '“Records no token” means the snapshot’s DefiLlama record carries no token or market cap for the protocol — a protocol may still have a token its record does not carry. Wrapped, staked and bridged products of tokens that already trade are excluded before ranking: WBTC, Binance staked ETH and USDT0 are off the board for that reason. Not financial advice.' }));
    app.appendChild(wrap);
    if (document.activeElement === document.body && state.selected) {
      var sel = app.querySelector('tr.sel');
      if (sel) sel.scrollIntoView({ block: 'nearest' });
    }
  }

  render();
})();
