// Passenger and driver maps: stops, route, taxi and passenger markers.
'use strict';

var views = {},
  heading = 0,
  lastTaxi = null;
var VAN =
  '<svg class="van" viewBox="0 0 26 44"><rect x="1" y="1" width="24" height="42" rx="7" fill="#ffc800" stroke="#14181a" stroke-width="2"/><path d="M4.500 13q8.500-5 17 0l-1.500 5h-14z" fill="#14181a"/><path d="M6 37h14l1 3H5z" fill="#14181a"/></svg>';
function icon(html, w, h) {
  return L.divIcon({ className: '', html: html, iconSize: [w, h], iconAnchor: [w / 2, h / 2] });
}
function ends() {
  return S.trip ? { from: S.trip.from, to: S.trip.to } : sel();
}
function ensureView(name, elId) {
  var el = $(elId);
  if (!el.offsetWidth) return;
  if (views[name]) {
    views[name].map.invalidateSize();
    return;
  }
  if (typeof L === 'undefined' || !L.maplibreGL) {
    el.innerHTML = '<p style="padding:16px">The map did not load. Check your connection and reload.</p>';
    return;
  }
  var map = L.map(el, { zoomControl: false, zoomSnap: 0.25 }).setView([3.158, 101.703], 14);
  // OpenStreetMap data served by OpenFreeMap. OpenStreetMap's own tile server blocks pages opened as a file.
  L.maplibreGL({ style: 'https://tiles.openfreemap.org/styles/positron', attributionControl: false }).addTo(
    map,
  );
  map.attributionControl.addAttribution(
    '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors, <a href="https://openfreemap.org" target="_blank" rel="noopener">OpenFreeMap</a>, &copy; <a href="https://openmaptiles.org" target="_blank" rel="noopener">OpenMapTiles</a>',
  );
  map.attributionControl.setPrefix(false);
  map.getPane('tooltipPane').style.zIndex = 590;
  var o = { interactive: false, keyboard: false };
  var v = { map: map, stops: L.layerGroup().addTo(map), route: L.layerGroup().addTo(map) };
  v.pax = L.marker(
    [S.pax.lat, S.pax.lon],
    Object.assign(
      {
        icon: L.divIcon({
          className: '',
          html: '<span class="me"><b>' + (name === 'p' ? 'You' : 'Passenger') + '</b></span>',
          iconSize: name === 'p' ? [50, 64] : [104, 64],
          iconAnchor: name === 'p' ? [25, 57] : [52, 57],
        }),
        zIndexOffset: 900,
      },
      o,
    ),
  ).addTo(map);
  v.taxi = L.marker(
    [S.taxi.lat, S.taxi.lon],
    Object.assign({ icon: icon(VAN, 26, 44), zIndexOffset: 500 }, o),
  ).addTo(map);
  views[name] = v;
  new ResizeObserver(function () {
    if (el.offsetWidth) {
      map.invalidateSize({ pan: false });
      drawStops(v);
      fit(v);
    }
  }).observe(el);
  drawStops(v);
  drawRoutes();
  fit(v);
}
// Only the two ends of this trip are labelled. The pickup name sits below its mark, because the "You" sign stands above it.
function drawStops(v) {
  v.stops.clearLayers();
  var e = ends();
  S.stops.forEach(function (s) {
    var k = s === e.from ? 'a' : s === e.to ? 'b' : 'o';
    var m = L.marker([s.lat, s.lon], {
      icon: icon('<span class="mk ' + k + '"></span>', 18, 18),
      interactive: false,
      keyboard: false,
    }).addTo(v.stops);
    var st = S.trip && S.trip.stage;
    if (
      k === 'o' ||
      (k === 'b' && st === 'arriving') ||
      (k === 'a' && (st === 'ontrip' || v.map.getSize().y < 240))
    )
      return;
    var up = k === 'b' && s.lat >= e.from.lat,
      t = document.createElement('span'),
      c = document.createElement('small');
    c.textContent = k === 'a' ? 'Pickup' : 'Drop-off';
    t.appendChild(c);
    t.appendChild(document.createTextNode(s.short));
    m.bindTooltip(t, {
      permanent: true,
      direction: up ? 'top' : 'bottom',
      offset: [0, up ? -14 : k === 'a' ? 22 : 14],
    });
  });
}
function line(v, pts, cls) {
  L.polyline(
    pts.map(function (p) {
      return [p.lat, p.lon];
    }),
    { className: cls, interactive: false },
  ).addTo(v.route);
}
function drawAllStops() {
  Object.keys(views).forEach(function (n) {
    drawStops(views[n]);
  });
}
function drawRoutes() {
  Object.keys(views).forEach(function (n) {
    var v = views[n];
    v.route.clearLayers();
    if (S.routes.trip && !(S.trip && S.trip.stage === 'arriving')) {
      line(v, S.routes.trip, 'case');
      line(v, S.routes.trip, 'trip');
    }
    if (S.routes.pickup) line(v, S.routes.pickup, 'pick');
  });
}
// Frame what matters now: the way to the pickup while the taxi is coming, otherwise the whole trip.
function fit(v) {
  var e = ends(),
    st = S.trip && S.trip.stage,
    p,
    h = v.map.getSize().y;
  if (st === 'arriving') p = (S.routes.pickup || []).concat([S.taxi, e.from]);
  else p = (S.routes.trip || []).concat([e.from, e.to]);
  v.map.fitBounds(
    L.latLngBounds(
      p.map(function (x) {
        return [x.lat, x.lon];
      }),
    ),
    {
      paddingTopLeft: [72, Math.min(76, h * 0.3)],
      paddingBottomRight: [72, Math.min(92, h * 0.34)],
      maxZoom: 17,
      animate: false,
    },
  );
}
function fitAll() {
  Object.keys(views).forEach(function (n) {
    fit(views[n]);
  });
}
function showRoute() {
  var e = ends();
  Object.keys(views).forEach(function (n) {
    drawStops(views[n]);
  });
  if (e.from === e.to) {
    S.routes.trip = null;
    drawRoutes();
    fitAll();
    return;
  }
  fitAll();
  getPath(e.from, e.to).then(function (r) {
    var n = ends();
    if (n.from !== e.from || n.to !== e.to) return;
    S.routes.trip = r.pts;
    drawRoutes();
    fitAll();
  });
}
function updateMarkers() {
  var a = lastTaxi,
    b = S.taxi;
  if (a && hav(a, b) > 0.002)
    heading =
      (Math.atan2((b.lon - a.lon) * Math.cos((b.lat * Math.PI) / 180), b.lat - a.lat) * 180) / Math.PI;
  if (!a || hav(a, b) > 0.002) lastTaxi = { lat: b.lat, lon: b.lon };
  Object.keys(views).forEach(function (n) {
    var v = views[n];
    v.taxi.setLatLng([b.lat, b.lon]);
    v.pax.setLatLng([S.pax.lat, S.pax.lon]);
    var s = v.taxi.getElement();
    if (s) s.firstChild.style.transform = 'rotate(' + heading.toFixed(0) + 'deg)';
  });
}
