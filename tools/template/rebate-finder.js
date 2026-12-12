/* Rebate finder, white-label version. Built from src/rebate-finder.js (the towntalk.ca demo).
   Reads everything client-specific from the #tt-config JSON that build_tools.py writes into the page:
   cfg.client = the client's client.json, cfg.rebates = the shared rebate file (plus any overrides).
   Leads go to the client's inbox through Web3Forms. With no leadKey set, the page runs in preview
   mode: nothing is sent, and the lead email is shown on screen instead. */
(function () {
  var root = document.getElementById('rebate-finder');
  if (!root) return;
  var cfg = JSON.parse(document.getElementById('tt-config').textContent);
  var C = cfg.client, P = cfg.rebates;
  var framed = window.parent !== window;

  // Hide upgrades this client doesn't install.
  if (C.upgrades && C.upgrades.length) {
    Array.prototype.forEach.call(root.querySelectorAll('.rb-upg'), function (u) {
      if (C.upgrades.indexOf(u.getAttribute('data-upg')) < 0) u.parentNode.removeChild(u);
    });
  }

  var LABEL = { attic: 'Attic insulation', walls: 'Exterior walls', basement: 'Basement walls', crawl: 'Crawl space',
    header: 'Rim joists / header', slab: 'Basement slab', windows: 'Windows and doors', air: 'Air sealing' };
  var HOME = { detached: 'Detached', semi: 'Semi-detached', row: 'Row or townhouse', mobile: 'Mobile home on foundation', stacked: 'Stacked townhouse or condo' };
  var HEAT = { gas: 'Natural gas (Enbridge)', 'gas-other': 'Natural gas (other utility)', electric: 'Electricity', oil: 'Oil', propane: 'Propane', wood: 'Wood' };
  // Foundation items count as one upgrade toward the 2- and 3-upgrade thresholds (conservative).
  var GROUP = { basement: 'foundation', crawl: 'foundation', header: 'foundation', slab: 'foundation' };

  function $(s) { return root.querySelector(s); }
  function $$(s) { return Array.prototype.slice.call(root.querySelectorAll(s)); }
  function val(n) { var i = root.querySelector('input[name="rb-' + n + '"]:checked'); return i ? i.value : undefined; }
  function money(n) { return '$' + Math.round(n).toLocaleString('en-CA'); }
  function esc(s) { var d = document.createElement('div'); d.textContent = s; return d.innerHTML; }
  function selected() { return $$('.rb-upg-head input:checked').map(function (i) { return i.value; }); }
  function hasFoundationWall(sel) { return sel.indexOf('basement') > -1 || sel.indexOf('crawl') > -1; }
  function has(sel, k) { return sel.indexOf(k) > -1; }

  $('#rb-fine').textContent = 'Estimate only, based on published program amounts as of ' + P.checked +
    '. Final rebates are confirmed by the program after your Energy Advisor’s follow-up assessment. The program runs to ' +
    P.deadline + ' and can end early. Work must not start before your first assessment.';

  var estimate = { total: 0, lines: [], path: '', kind: 'none' };
  var kind = 'none'; // what the last calc() found: none, blocked, attic (attic-only path) or bundle

  function calc() {
    var sel = selected(), notes = [], lines = [], total = 0, path = '';
    kind = 'none';
    var postal = $('#rb-postal').value.trim().toUpperCase();
    if (postal && !/^[KLMNP]/.test(postal)) return stop('This program is for Ontario homes. Check your postal code.');
    if (val('own') === 'renter') return stop('Rebates go to the property owner. Ask your landlord, who can apply for a rental home.');
    if (val('htype') === 'stacked') return stop('Stacked townhouses and condo units aren’t eligible for this program.');
    if (val('heat') === 'gas-other') return stop('Gas-heated homes need to be Enbridge Gas customers to qualify.');
    if (!sel.length) return render(0, [], 'Choose an upgrade to see your estimate.', []);

    var gas = val('heat') === 'gas';
    var atticNow = val('atticNow'), atticType = val('atticType');
    var units = {};
    sel.forEach(function (s) { if (!(s === 'header' && !hasFoundationWall(sel))) units[GROUP[s] || s] = 1; });
    if (has(sel, 'header') && !hasFoundationWall(sel)) notes.push('Rim joist insulation only qualifies alongside basement or crawl space wall work.');
    if (has(sel, 'attic') && atticType === 'standard' && atticNow === 'full') notes.push('Attics already above R-35 don’t qualify for the attic rebate.');
    var atticOk = has(sel, 'attic') && !(atticType === 'standard' && atticNow === 'full');
    if (!atticOk) delete units.attic;
    var count = Object.keys(units).length;

    // Path A: attic on its own, no assessment needed
    if (count === 1 && units.attic) {
      var amt = atticType === 'cathedral' ? P.standaloneAttic.cathedral : P.standaloneAttic[atticNow];
      notes.push('The attic-only rebate also can’t be more than half the project cost. Your quote will confirm the final amount.');
      lines.push(['Attic insulation', amt]);
      var bundleAmt = (atticType === 'cathedral' ? P.bundleAttic.cathedral : P.bundleAttic[atticNow]) + P.assessment;
      kind = 'attic';
      notes.push('Adding a second upgrade, with before-and-after energy assessments, would raise the attic portion to about ' + money(bundleAmt) + ' including the ' + money(P.assessment) + ' assessment rebate.');
      return render(amt, lines, 'Attic-only path: no energy assessment needed.', notes);
    }

    if (count < 2) {
      notes.push('Add one more upgrade, such as attic insulation, to unlock these rebates.');
      return render(0, [], 'Most insulation rebates need two or more upgrades.', notes);
    }

    // Path B: bundle with energy assessment
    var measures = 0;
    function add(k, a) { lines.push([LABEL[k], a]); measures += a; }
    if (atticOk) add('attic', atticType === 'cathedral' ? P.bundleAttic.cathedral : P.bundleAttic[atticNow]);
    if (has(sel, 'walls')) add('walls', P.walls[val('walls')]);
    if (has(sel, 'basement')) add('basement', P.basement[val('basement')]);
    if (has(sel, 'crawl')) add('crawl', P.crawl[val('crawl')]);
    if (has(sel, 'header') && hasFoundationWall(sel)) add('header', P.header);
    if (has(sel, 'slab')) add('slab', P.slab);
    if (has(sel, 'windows')) {
      var n = Math.max(0, parseInt($('#rb-windowCount').value, 10) || 0);
      if (n < 3) notes.push('Windows need at least three openings, or one door or skylight.');
      add('windows', n * P.window);
    }
    if (has(sel, 'air')) { add('air', P.air); notes.push('Air sealing is paid only if the target is met, so it’s safest as a third upgrade.'); }
    var cap = gas ? P.caps.gas : P.caps.other;
    // The program maximum includes the assessment rebate (Terms and Conditions s.7(d)).
    var bonus = count >= 3 ? (P.thirdBonus || 0) : 0;
    var room = cap - P.assessment - bonus;
    if (measures > room) { lines.push(['Program maximum applied', room - measures]); measures = room; }
    if (bonus) lines.push(['Bonus for three upgrades', bonus]);
    lines.push(['Energy assessment rebate', P.assessment]);
    notes.push('To claim rebates, your home needs an energy assessment before and after the work. The assessment costs ' + money(P.assessmentCost) + ' plus HST, paid to the energy advisor, and the program pays the ' + money(P.assessment) + ' back.');
    total = measures + bonus + P.assessment;
    kind = 'bundle';
    path = 'Bundle path: ' + count + ' upgrades with a before-and-after energy assessment.';
    if (count === 2 && P.thirdBonus) notes.push('A third upgrade adds a ' + money(P.thirdBonus) + ' bonus.');
    return render(total, lines, path, notes);
  }

  function stop(msg) { kind = 'blocked'; render(0, [], 'Not eligible as entered.', [msg], true); }

  function render(total, lines, path, notes, blocked) {
    $('#rb-total').textContent = money(total);
    $('#rb-path').textContent = path;
    $('#rb-lines').innerHTML = lines.map(function (l) {
      return '<li><span>' + l[0] + '</span><span>' + (l[1] < 0 ? '−' + money(-l[1]) : money(l[1])) + '</span></li>';
    }).join('');
    $('#rb-notes').innerHTML = notes.map(function (n) { return '<p class="rb-note' + (blocked ? ' rb-stop' : '') + '">' + n + '</p>'; }).join('');
    if ($('#rb-quoteBtn')) $('#rb-quoteBtn').disabled = total <= 0;
    var sel = blocked ? [] : selected();
    $$('.rb-zone').forEach(function (z) {
      var k = z.getAttribute('data-z');
      var on = has(sel, k) || (k === 'basement' && has(sel, 'crawl') && val('crawl') !== 'ceiling') ||
        (k === 'header' && has(sel, 'crawl') && val('crawl') === 'ceiling');
      z.classList.toggle('on', on);
    });
    estimate = { total: total, lines: lines, path: path, kind: kind, notes: notes };
    // Sales mode (sales.js) listens for this to rebuild the "Your Real Cost" sheet.
    root.dispatchEvent(new CustomEvent('tt:estimate', { detail: {
      estimate: estimate, upgrades: sel.map(function (k) { return LABEL[k]; }),
      postal: $('#rb-postal').value.trim().toUpperCase(), home: HOME[val('htype')], heat: HEAT[val('heat')],
      gas: val('heat') === 'gas', blocked: !!blocked } }));
  }

  $$('.rb-upg-head input').forEach(function (cb) {
    cb.addEventListener('change', function () { cb.closest('.rb-upg').classList.toggle('open', cb.checked); });
  });
  root.addEventListener('change', function (e) {
    if (e.target.name === 'rb-atticType') $('#rb-atticLevelQ').style.display = val('atticType') === 'cathedral' ? 'none' : '';
  });
  var main = $('.rb-main');
  main.addEventListener('input', calc);
  main.addEventListener('change', calc);

  // Sales mode has no lead form: the rep makes a PDF instead (see sales.js).
  if ($('#rb-lead')) {
    $('#rb-quoteBtn').addEventListener('click', function () {
      $('#rb-lead').hidden = false; $('#rb-quoteBtn').hidden = true; $('#rb-lname').focus();
    });

    function tell(msg) { if (framed) try { window.parent.postMessage(Object.assign({ tt: 1, slug: C.slug }, msg), '*'); } catch (e) {} }

    function done(rows, sent) {
      $('#rb-lead').hidden = true; $('#rb-sent').hidden = false;
      $('#rb-sentMsg').textContent = sent ? (C.thankYou || (C.business + ' will be in touch shortly.'))
        : 'Preview mode: nothing was sent. Once a lead key is set, this goes straight to ' + C.business + '.';
      if (!sent) {
        var lead = root.querySelector('.rf-lead');
        lead.querySelector('tbody').innerHTML = rows.map(function (r) { return '<tr><th scope="row">' + r[0] + '</th><td>' + esc(r[1]) + '</td></tr>'; }).join('');
        lead.hidden = false;
      }
      var ev = { estimate: Math.round(estimate.total), upgrades: selected().length };
      tell({ type: 'lead', detail: ev });
      if (!framed && window.gtag) window.gtag('event', 'rebate_lead', { value: ev.estimate, currency: 'CAD' });
    }

    $('#rb-lead').addEventListener('submit', function (e) {
      e.preventDefault();
      var err = $('#rb-leadErr');
      var name = $('#rb-lname').value.trim(), email = $('#rb-lemail').value.trim();
      if (!name || !/^\S+@\S+\.\S+$/.test(email)) { err.textContent = 'Enter your name and a valid email.'; err.hidden = false; return; }
      if (!$('#rb-lconsent').checked) { err.textContent = 'Check the consent box so we can contact you.'; err.hidden = false; return; }
      err.hidden = true;
      var rows = [
        ['Name', name], ['Email', email], ['Phone', $('#rb-lphone').value.trim() || '—'],
        ['Postal code', $('#rb-postal').value.trim().toUpperCase() || '—'],
        ['Home', HOME[val('htype')]], ['Owner', val('own') === 'landlord' ? 'Landlord (rental)' : 'Lives in the home'],
        ['Heating', HEAT[val('heat')]],
        ['Upgrades', selected().map(function (k) { return LABEL[k]; }).join(', ')],
        ['Estimated rebate', money(estimate.total)], ['Path', estimate.path],
        ['Breakdown', estimate.lines.map(function (l) { return l[0] + ': ' + money(l[1]); }).join('; ')],
        ['Consent', 'Agreed to be contacted by ' + C.business + ' about this quote']
      ];
      if (!C.leadKey) return done(rows, false);
      if ($('#rb-botcheck').checked) return done(rows, true); // bots tick the hidden box; drop silently
      var btn = $('#rb-submit'); btn.disabled = true; btn.textContent = 'Sending…';
      var body = { access_key: C.leadKey, subject: (C.leadSubject || 'New rebate quote request') + ': ' + name + ', ' + money(estimate.total),
        from_name: C.business + ' rebate calculator', replyto: email, botcheck: '',
        'Next step': 'New rebate lead. The homeowner wants a quote and an energy advisor referral. Please send both within 1 business day.' };
      rows.forEach(function (r) { body[r[0]] = r[1]; });
      fetch('https://api.web3forms.com/submit', { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify(body) })
        .then(function (r) { return r.json(); })
        .then(function (j) { if (!j.success) throw new Error(j.message || 'failed'); done(rows, true); })
        .catch(function () {
          btn.disabled = false; btn.textContent = 'Request my quote';
          err.textContent = 'Sorry, that didn’t go through. Please try again' + (C.phone ? ' or call ' + C.phone : '') + '.';
          err.hidden = false;
        });
    });

  }

  // Keep the embedding page's iframe the same height as this page.
  var lastH = 0;
  function sendHeight() {
    var h = Math.ceil(document.documentElement.getBoundingClientRect().height);
    if (h !== lastH) { lastH = h; tell({ type: 'height', height: h }); }
  }
  if (framed) {
    if (window.ResizeObserver) new ResizeObserver(sendHeight).observe(document.documentElement);
    window.addEventListener('load', sendHeight);
    setInterval(sendHeight, 1000);
  }

  calc();
})();
