/* Sales mode: the rep's "Your Real Cost" sheet. Runs after rebate-finder.js, which does the rebate
   maths and fires a 'tt:estimate' event on #rebate-finder after every change. This file adds the
   homeowner and quote fields, works out quote − rebates = real cost, fills in the printable sheet,
   and opens the browser's print window so the rep can save it as a PDF.
   Nothing is stored or sent: the page forgets everything when it is closed or cleared. */
(function () {
  var root = document.getElementById('rebate-finder');
  if (!root || !document.getElementById('rq-sheet')) return;
  var cfg = JSON.parse(document.getElementById('tt-config').textContent);
  var C = cfg.client, P = cfg.rebates;
  var HST = typeof P.hst === 'number' ? P.hst : 0.13;
  var last = null;

  function $(id) { return document.getElementById(id); }
  function money(n) { return (n < 0 ? '−' : '') + '$' + Math.abs(Math.round(n)).toLocaleString('en-CA'); }
  function esc(s) { var d = document.createElement('div'); d.textContent = s; return d.innerHTML; }
  function text(id, s) { $(id).textContent = s; }
  function price() {
    var n = parseFloat(($('rq-price').value || '').replace(/[^0-9.]/g, ''));
    return isFinite(n) && n > 0 ? n : 0;
  }
  function longDate(d) { return d.toLocaleDateString('en-CA', { year: 'numeric', month: 'long', day: 'numeric' }); }

  function update() {
    if (!last) return;
    var est = last.estimate, quote = price();
    var bundle = est.kind === 'bundle', attic = est.kind === 'attic';
    var lines = est.lines.slice(), rebate = est.total;

    // Attic-only rebates can't be more than half the project cost: now we know the cost, apply it.
    if (attic && quote && P.standaloneAttic && P.standaloneAttic.pctOfCost) {
      var max = quote * P.standaloneAttic.pctOfCost;
      if (rebate > max) { lines.push(['Limited to ' + Math.round(P.standaloneAttic.pctOfCost * 100) + '% of the project cost', max - rebate]); rebate = max; }
    }
    var addFee = bundle && $('rq-assess').checked;
    var fee = addFee ? P.assessmentCost * (1 + HST) : 0;
    var upfront = quote + fee;
    var net = Math.max(0, upfront - rebate);
    var ok = quote > 0 && rebate > 0 && !last.blocked;

    // Side panel
    text('rq-net', ok ? money(net) : '$0');
    var sum = [['Quote', quote ? money(quote) : '—']];
    if (addFee) sum.push(['Energy assessments + HST', money(fee)]);
    sum.push(['Estimated rebates', rebate ? money(-rebate) : '$0']);
    $('rq-sum').innerHTML = sum.map(function (r) { return '<li><span>' + r[0] + '</span><span>' + r[1] + '</span></li>'; }).join('');
    var missing = [];
    if (!$('rq-name').value.trim()) missing.push('the homeowner’s name');
    if (!quote) missing.push('your quote total');
    if (!rebate || last.blocked) missing.push('upgrades that qualify for a rebate');
    $('rq-missing').hidden = !missing.length;
    $('rq-missing').textContent = missing.length ? 'To make the sheet, add ' + missing.join(', ').replace(/, ([^,]*)$/, ' and $1') + '.' : '';
    $('rq-pdf').disabled = missing.length > 0;

    // Sheet: header details
    text('rs-for', $('rq-name').value.trim() || 'Homeowner name');
    var addr = [$('rq-address').value.trim(), $('rq-city').value.trim(), last.postal].filter(Boolean).join(', ');
    text('rs-addr', addr);
    text('rs-date', longDate(new Date()));
    var num = $('rq-number').value.trim(), rep = $('rq-rep').value.trim();
    $('rs-numW').hidden = !num; text('rs-num', num);
    $('rs-repW').hidden = !rep; text('rs-rep', rep);

    // The equation
    text('rs-q1', money(upfront));
    text('rs-q1l', addFee ? 'You pay upfront' : 'Your quote');
    text('rs-r1', money(rebate));
    text('rs-n1', ok ? money(net) : '$0');
    text('rs-save', ok && upfront ? 'You save ' + Math.round(rebate / upfront * 100) + '% with rebates' : '');

    // Breakdown table
    var rows = '<tr><th>' + esc(last.upgrades.join(', ') || 'Insulation work') + (num ? ' (quote ' + esc(num) + ')' : '') + '</th><td>' + money(quote) + '</td></tr>';
    if (addFee) rows += '<tr><th>Energy assessments, before and after, paid to your advisor (' + money(P.assessmentCost) + ' + HST)</th><td>' + money(fee) + '</td></tr>';
    rows += '<tr class="rq-sub-total"><th>You pay upfront</th><td>' + money(upfront) + '</td></tr>';
    rows += '<tr class="rq-group"><th colspan="2">Estimated rebates paid back to you</th></tr>';
    rows += lines.map(function (l) { return '<tr class="rq-indent"><th>' + esc(l[0]) + '</th><td>' + money(l[1]) + '</td></tr>'; }).join('');
    rows += '<tr class="rq-sub-total"><th>Total estimated rebates</th><td>' + money(-rebate) + '</td></tr>';
    rows += '<tr class="rq-total"><th>Your real cost</th><td>' + money(net) + '</td></tr>';
    $('rs-table').innerHTML = rows;
    text('rs-upfront', bundle
      ? 'The rebate is paid to you by the program after your final energy assessment, so you pay the full amount upfront and get the rebate back later.'
      : 'The rebate is paid to you by the program after the work is done, so you pay the full amount upfront and get the rebate back later.');

    // Next steps
    var steps = bundle ? [
      ['Accept this quote', 'Sign below or call us, and we’ll book your work date.'],
      ['First energy assessment', 'We refer you to a registered energy advisor, who assesses your home before any work starts.'],
      ['We do the work', C.business + ' completes the upgrades listed above.'],
      ['Final assessment and rebate', 'The advisor reassesses your home and submits it. The program pays your rebate, including the ' + money(P.assessment) + ' back for the assessments.']
    ] : [
      ['Accept this quote', 'Sign below or call us, and we’ll book your work date.'],
      ['We do the work', C.business + ' completes the attic insulation.'],
      ['Claim your rebate', 'We give you the invoice and details you need to apply, and the program pays your rebate.']
    ];
    $('rs-steps').innerHTML = steps.map(function (s) { return '<li><strong>' + esc(s[0]) + '</strong><span>' + esc(s[1]) + '</span></li>'; }).join('');

    var note = $('rq-note').value.trim();
    $('rs-note').hidden = !note; text('rs-note', note);
    var v = $('rq-valid').value;
    text('rs-valid', v ? 'This quote is valid until ' + longDate(new Date(v + 'T12:00:00')) + '.' : '');
  }

  root.addEventListener('tt:estimate', function (e) { last = e.detail; update(); });
  ['rq-name', 'rq-address', 'rq-city', 'rq-price', 'rq-assess', 'rq-number', 'rq-valid', 'rq-rep', 'rq-note'].forEach(function (id) {
    $(id).addEventListener('input', update);
    $(id).addEventListener('change', update);
  });

  // The browser uses the page title as the PDF's file name.
  var baseTitle = document.title;
  $('rq-pdf').addEventListener('click', function () {
    var who = $('rq-name').value.trim().replace(/[\\/:*?"<>|]+/g, '');
    document.title = 'Your Real Cost - ' + (who || 'Homeowner') + ' - ' + C.business;
    window.print();
  });
  window.addEventListener('afterprint', function () { document.title = baseTitle; });

  // Demo page only: one tap fills in a realistic example so prospects see a finished sheet.
  if ($('rq-demo-fill')) $('rq-demo-fill').addEventListener('click', function () {
    var form = root.querySelector('form.rb-main');
    form.reset();
    var set = { 'rq-name': 'Pat and Sam Morgan', 'rq-address': '42 Maple Street', 'rq-city': 'Barrie', 'rb-postal': 'L4N 2B7',
      'rq-price': '9,850', 'rq-number': 'Q-1042', 'rq-rep': 'Chris Lee', 'rq-note': 'Price includes removing the old insulation and sealing the attic hatch.' };
    Object.keys(set).forEach(function (id) { $(id).value = set[id]; });
    var v = new Date(); v.setDate(v.getDate() + 30); $('rq-valid').value = v.toISOString().slice(0, 10);
    ['attic', 'walls', 'basement'].forEach(function (k) {
      var u = root.querySelector('.rb-upg[data-upg="' + k + '"]');
      if (u) { u.querySelector('.rb-upg-head input').checked = true; u.classList.add('open'); }
    });
    $('rb-atticLevelQ').style.display = '';
    form.dispatchEvent(new Event('change'));
    $('rq-sheet').scrollIntoView({ behavior: 'smooth', block: 'start' });
  });

  // rebate-finder.js ran its first estimate before this file loaded, so ask for a fresh one.
  root.querySelector('form.rb-main').dispatchEvent(new Event('change'));

  // Keep the rep's name between homeowners; clear everything else.
  $('rq-reset').addEventListener('click', function () {
    var rep = $('rq-rep').value;
    root.querySelector('form.rb-main').reset();
    $('rq-rep').value = rep;
    Array.prototype.forEach.call(root.querySelectorAll('.rb-upg'), function (u) { u.classList.remove('open'); });
    root.querySelector('form.rb-main').dispatchEvent(new Event('change'));
    $('rb-atticLevelQ').style.display = '';
    window.scrollTo(0, 0);
    $('rq-name').focus();
  });
})();
