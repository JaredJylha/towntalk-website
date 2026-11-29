/* Town Talk tool loader. A client's website pastes:
     <div class="towntalk-tool" data-client="smith-insulation"></div>
     <script src="https://tools.towntalk.ca/embed.js" async></script>
   This finds each placeholder, loads that client's tool in an iframe, keeps the iframe as tall as
   the tool, and passes a "rebate_lead" event to the page's Google Analytics (gtag or GTM). */
(function () {
  var me = document.currentScript || document.querySelector('script[src*="embed.js"]');
  var base = me ? me.src.replace(/embed\.js(\?.*)?$/, '') : 'https://tools.towntalk.ca/';
  var frames = [];

  function mount(el) {
    if (el.getAttribute('data-tt-mounted')) return;
    var slug = (el.getAttribute('data-client') || '').replace(/[^a-z0-9-]/g, '');
    if (!slug) return;
    el.setAttribute('data-tt-mounted', '1');
    var f = document.createElement('iframe');
    f.src = base + slug + '/';
    f.title = el.getAttribute('data-title') || 'Rebate calculator';
    f.loading = 'lazy';
    f.setAttribute('scrolling', 'no');
    f.style.cssText = 'display:block;width:100%;border:0;overflow:hidden;height:' + (el.getAttribute('data-height') || '1400') + 'px';
    el.appendChild(f);
    frames.push(f);
  }

  window.addEventListener('message', function (e) {
    var d = e.data;
    if (!d || d.tt !== 1 || base.indexOf(e.origin) !== 0) return;
    for (var i = 0; i < frames.length; i++) {
      if (frames[i].contentWindow !== e.source) continue;
      if (d.type === 'height' && d.height > 200) frames[i].style.height = d.height + 'px';
      if (d.type === 'lead') {
        var p = { tool: 'rebate_finder', client: d.slug, value: (d.detail || {}).estimate || 0, currency: 'CAD' };
        if (typeof window.gtag === 'function') window.gtag('event', 'rebate_lead', p);
        else if (window.dataLayer) window.dataLayer.push(Object.assign({ event: 'rebate_lead' }, p));
      }
    }
  });

  function run() { Array.prototype.forEach.call(document.querySelectorAll('.towntalk-tool[data-client]'), mount); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', run); else run();
})();
