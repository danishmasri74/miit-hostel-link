// Distances between stops, the tariff and the fare chart.
'use strict';

function hav(a, b) {
  var t = function (x) {
      return (x * Math.PI) / 180;
    },
    dLat = t(b.lat - a.lat),
    dLon = t(b.lon - a.lon);
  var h =
    Math.pow(Math.sin(dLat / 2), 2) +
    Math.cos(t(a.lat)) * Math.cos(t(b.lat)) * Math.pow(Math.sin(dLon / 2), 2);
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}
function lineLen(pts) {
  var m = 0;
  for (var i = 1; i < pts.length; i++) m += hav(pts[i - 1], pts[i]);
  return m;
}
var pathCache = {};
var key = function (a, b) {
  return a.lat.toFixed(5) + ',' + a.lon.toFixed(5) + '>' + b.lat.toFixed(5) + ',' + b.lon.toFixed(5);
};
function fetchOSRM(a, b) {
  var ctrl = new AbortController(),
    t = setTimeout(function () {
      ctrl.abort();
    }, 3000);
  var url =
    'https://router.project-osrm.org/route/v1/driving/' +
    a.lon +
    ',' +
    a.lat +
    ';' +
    b.lon +
    ',' +
    b.lat +
    '?overview=full&geometries=geojson';
  return fetch(url, { signal: ctrl.signal })
    .then(function (r) {
      if (!r.ok) throw 0;
      return r.json();
    })
    .then(function (j) {
      var rt = j.routes && j.routes[0];
      if (!rt) throw 0;
      return {
        pts: rt.geometry.coordinates.map(function (c) {
          return { lat: c[1], lon: c[0] };
        }),
        km: rt.distance / 1000,
        routed: true,
      };
    })
    .catch(function () {
      return null;
    })
    .then(function (v) {
      clearTimeout(t);
      return v;
    });
}
function getPath(a, b) {
  var k = key(a, b);
  if (!pathCache[k]) {
    pathCache[k] = fetchOSRM(a, b).then(function (r) {
      if (r) return r;
      return {
        pts: [
          { lat: a.lat, lon: a.lon },
          { lat: b.lat, lon: b.lon },
        ],
        km: hav(a, b) * 1.3,
        routed: false,
      };
    });
  }
  return pathCache[k];
}
// Measured road distances between the stops (OpenStreetMap routing, December 2026), so a slow routing server cannot change a fare.
var ROAD_KM = {
  '3.15933,101.70131>3.16097,101.70482': 0.589,
  '3.15933,101.70131>3.12451,101.67333': 6.794,
  '3.15933,101.70131>3.11979,101.66522': 9.956,
  '3.16097,101.70482>3.15933,101.70131': 1.623,
  '3.16097,101.70482>3.12451,101.67333': 6.877,
  '3.16097,101.70482>3.11979,101.66522': 10.038,
  '3.12451,101.67333>3.15933,101.70131': 7.015,
  '3.12451,101.67333>3.16097,101.70482': 7.609,
  '3.12451,101.67333>3.11979,101.66522': 3.082,
  '3.11979,101.66522>3.15933,101.70131': 8.384,
  '3.11979,101.66522>3.16097,101.70482': 8.978,
  '3.11979,101.66522>3.12451,101.67333': 2.154,
};
var doneKm = {};
function estKm(a, b) {
  var k = key(a, b);
  return ROAD_KM[k] !== undefined ? ROAD_KM[k] : doneKm[k] !== undefined ? doneKm[k] : hav(a, b) * 1.3;
}
// One fare per stop pair: average of the two directions' road distances.
function fareKm(a, b) {
  return (estKm(a, b) + estKm(b, a)) / 2;
}
function perSeat(km) {
  var raw = Math.max(S.tariff.min, S.tariff.base + S.tariff.perKm * km);
  return Math.round(raw * 20) / 20;
}
function prefetch(a, b) {
  return getPath(a, b).then(function (r) {
    doneKm[key(a, b)] = r.km;
    return r;
  });
}
function prefetchAll() {
  var jobs = [];
  S.stops.forEach(function (a) {
    S.stops.forEach(function (b) {
      if (a !== b) jobs.push(prefetch(a, b));
    });
  });
  Promise.all(jobs).then(function () {
    renderMatrix();
    quote();
  });
}

function renderMatrix() {
  var m = $('#matrix');
  m.textContent = '';
  var n = S.stops.length;
  S.stops.forEach(function (a, i) {
    var tr = m.insertRow();
    for (var j = 0; j < i; j++) {
      var b = S.stops[j],
        km = fareKm(a, b),
        td = tr.insertCell(),
        k = document.createElement('small');
      td.textContent = perSeat(km).toFixed(2);
      k.textContent = km.toFixed(1) + ' km';
      td.appendChild(k);
      td.setAttribute(
        'aria-label',
        b.short + ' and ' + a.short + ', ' + rm(perSeat(km)) + ', ' + km.toFixed(1) + ' km',
      );
    }
    var th = document.createElement('th');
    th.scope = 'row';
    th.colSpan = i === 0 ? 2 : 1;
    th.textContent = a.short;
    tr.appendChild(th);
  });
}
function readTariff() {
  commit(function (w) {
    [
      ['base', '#tBase'],
      ['perKm', '#tKm'],
      ['min', '#tMin'],
    ].forEach(function (x) {
      var v = parseFloat($(x[1]).value);
      if (isFinite(v) && v >= 0) w.tariff[x[0]] = v;
    });
  });
}
// Take over a changed tariff or stop, unless it is the box being typed in.
function applyFares(w) {
  var k = JSON.stringify([w.tariff, w.stops]);
  if (k === shown.fares) return;
  shown.fares = k;
  var put = function (box, v) {
    if (box !== document.activeElement) box.value = v;
  };
  S.tariff = copy(w.tariff);
  put($('#tBase'), w.tariff.base.toFixed(2));
  put($('#tKm'), w.tariff.perKm.toFixed(2));
  put($('#tMin'), w.tariff.min.toFixed(2));
  var moved = false;
  S.stops.forEach(function (s, i) {
    ['short', 'lat', 'lon'].forEach(function (f) {
      if (s[f] !== w.stops[i][f]) moved = true;
      s[f] = w.stops[i][f];
      put($('#st' + i + f), s[f]);
    });
    s.name = s.short;
  });
  if (moved) {
    pathCache = {};
    doneKm = {};
    fillSelects(true);
    prefetchAll();
    shown.trip = 'changed';
  }
  renderMatrix();
  quote();
}
function buildStopEditor() {
  S.stops.forEach(function (s, i) {
    var g = document.createElement('div');
    g.className = 'stop';
    var f = [
      ['Name', 'short', 'text'],
      ['Latitude', 'lat', 'number'],
      ['Longitude', 'lon', 'number'],
    ].map(function (d) {
      var l = document.createElement('label'),
        inp = document.createElement('input');
      l.textContent = d[0];
      inp.type = d[2];
      inp.value = s[d[1]];
      inp.id = 'st' + i + d[1];
      if (d[2] === 'number') inp.step = 'any';
      l.appendChild(inp);
      g.appendChild(l);
      return inp;
    });
    g.addEventListener('change', function () {
      var a = parseFloat(f[1].value),
        o = parseFloat(f[2].value);
      commit(function (w) {
        if (isActive(w.trip)) return false;
        if (isFinite(a) && Math.abs(a) <= 90) w.stops[i].lat = a;
        if (isFinite(o) && Math.abs(o) <= 180) w.stops[i].lon = o;
        var n = f[0].value.trim().slice(0, 40);
        if (n) w.stops[i].short = w.stops[i].name = n;
      });
    });
    $('#stopEd').appendChild(g);
  });
}
function fillSelects(keep) {
  var f = $('#pFrom').value,
    t = $('#pTo').value;
  [$('#pFrom'), $('#pTo')].forEach(function (el) {
    el.textContent = '';
    S.stops.forEach(function (s) {
      el.add(new Option(s.short, s.id));
    });
  });
  $('#pFrom').value = keep && f ? f : S.stops[0].id;
  $('#pTo').value = keep && t ? t : S.stops[1].id;
}
