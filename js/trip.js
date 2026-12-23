// Taxi movement and the trip stages: request, accept, arrive, ride, complete.
'use strict';

/* The simulated drive is stored as a path, a start time and a speed.
   Every device works out the taxi's position from those, so they all agree and nobody has to stay online to drive it. */
var pathKey = '';
function readMotion(m) {
  if (!m) {
    S.path = null;
    pathKey = '';
    return;
  }
  if (pathKey !== m.path) {
    var pts;
    try {
      pts = JSON.parse(m.path).map(function (p) {
        return { lat: +p[0], lon: +p[1] };
      });
    } catch (e) {
      pts = [];
    }
    if (!pts.length) {
      S.path = null;
      return;
    }
    var cum = [0];
    for (var i = 1; i < pts.length; i++) cum.push(cum[i - 1] + hav(pts[i - 1], pts[i]) * 1000);
    S.path = { pts: pts, cum: cum, total: cum[cum.length - 1] };
    pathKey = m.path;
  }
  S.path.start = m.start;
  S.path.d0 = m.d0;
  S.path.speed = m.speed;
}
function newMotion(pts, speed) {
  return {
    path: JSON.stringify(
      pts.map(function (p) {
        return [+p.lat.toFixed(5), +p.lon.toFixed(5)];
      }),
    ),
    start: now(),
    d0: 0,
    speed: speed,
  };
}
function driven() {
  var p = S.path;
  return Math.min(p.total, p.d0 + (Math.max(0, now() - p.start) / 1000) * SPEED_MS * p.speed);
}
// Work out where the taxi and the passenger are now.
function place() {
  var p = S.path,
    st = S.trip && S.trip.stage;
  if (p) {
    var d = driven(),
      k = 1;
    while (k < p.pts.length - 1 && p.cum[k] < d) k++;
    var a = p.pts[k - 1],
      b = p.pts[k] || a,
      f = p.pts[k] ? (d - p.cum[k - 1]) / (p.cum[k] - p.cum[k - 1] || 1) : 0;
    S.taxi = { lat: a.lat + (b.lat - a.lat) * f, lon: a.lon + (b.lon - a.lon) * f };
    S.remainingM = p.total - d;
  } else {
    S.taxi = point(world.taxi);
    S.remainingM = 0;
  }
  S.pax = point(st === 'ontrip' || st === 'done' ? S.taxi : world.pax || (S.trip || sel()).from);
  updateMarkers();
}
var lastFinish = 0;
setInterval(function () {
  if (!S.path || !S.trip) return;
  place();
  render();
  if (driven() >= S.path.total && Date.now() - lastFinish > 1000) {
    lastFinish = Date.now();
    if (S.trip.stage === 'arriving') arrivedPickup();
    else completeTrip();
  }
}, 100);
// Leave the taxi where it is now.
function park(w) {
  w.taxi = point(S.taxi);
  w.motion = null;
}

// In simulated mode the next step happens by itself. Any device may do it, and the first one counts.
var startTimer = null,
  planning = false;
function keepGoing() {
  var t = S.trip;
  if (!t || S.src !== 'sim') return;
  if (t.stage === 'paid' && !startTimer) {
    startTimer = setTimeout(
      function () {
        startTimer = null;
        if (S.src === 'sim') startTrip();
      },
      Math.max(0, t.paid.at.getTime() + 2000 - now()),
    );
  }
  if ((t.stage === 'arriving' || t.stage === 'ontrip') && !S.path && !planning) {
    planning = true;
    getPath(S.taxi, t.stage === 'arriving' ? t.from : t.to)
      .then(function (r) {
        return commit(function (w) {
          if (!w.trip || w.trip.id !== t.id || w.trip.stage !== t.stage || w.motion || w.src !== 'sim')
            return false;
          w.motion = newMotion(r.pts, w.speed);
        });
      })
      .then(function () {
        planning = false;
        setTimeout(keepGoing, 1000);
      });
  }
}
// Move the current trip from one stage to the next, once.
function step(from, to, also) {
  var id = S.trip && S.trip.id;
  return commit(function (w) {
    if (!w.trip || w.trip.id !== id || w.trip.stage !== from) return false;
    w.trip.stage = to;
    if (also) return also(w);
  });
}

function rid() {
  return (
    'T' +
    Math.floor(Date.now() / 1000)
      .toString(36)
      .toUpperCase()
      .slice(-5) +
    Math.floor(Math.random() * 90 + 10)
  );
}
function sel() {
  return { from: STOP_BY($('#pFrom').value), to: STOP_BY($('#pTo').value), seats: S.seats };
}
function quote() {
  var q = sel(),
    same = q.from === q.to;
  if (!same) $('#pErr').textContent = '';
  if (same) {
    $('#pFare').textContent = 'RM –';
    $('#pFareNote').textContent = '';
    return;
  }
  var km = fareKm(q.from, q.to),
    ps = perSeat(km);
  $('#pFare').textContent = rm(ps * q.seats);
  $('#pFareNote').textContent = (q.seats > 1 ? q.seats + ' x ' + rm(ps) + ', ' : '') + km.toFixed(1) + ' km';
}
function isActive(t) {
  return !!t && t.stage !== 'done' && t.stage !== 'declined';
}
function activeTrip() {
  return isActive(S.trip);
}
function requestRide() {
  if (activeTrip()) return;
  var q = sel();
  if (q.from === q.to) {
    $('#pErr').textContent = 'Pickup and drop-off are the same. Choose two different stops.';
    return;
  }
  $('#pBook').disabled = true;
  Promise.all([prefetch(q.from, q.to), prefetch(q.to, q.from)])
    .then(function () {
      var km = fareKm(q.from, q.to),
        ps = perSeat(km),
        id = rid();
      return commit(function (w) {
        if (isActive(w.trip)) return false;
        w.motion = null;
        w.trip = {
          id: id,
          from: q.from.id,
          to: q.to.id,
          seats: q.seats,
          perSeat: ps,
          fare: Math.round(ps * q.seats * 100) / 100,
          km: km,
          stage: 'requested',
          paid: null,
        };
      });
    })
    .then(function () {
      $('#pBook').disabled = false;
    });
}
function cancelTrip() {
  if (S.payBusy) return;
  commit(function (w) {
    if (!w.trip || ['requested', 'arriving', 'pay'].indexOf(w.trip.stage) < 0) return false;
    park(w);
    w.trip = null;
  });
}
function newTrip() {
  commit(function (w) {
    if (isActive(w.trip)) return false;
    w.trip = null;
  });
}
function acceptTrip() {
  step('requested', 'arriving', function (w) {
    return w.online;
  });
}
function declineTrip() {
  step('requested', 'declined');
}
function arrivedPickup() {
  step('arriving', 'pay', park);
}
function startTrip() {
  step('paid', 'ontrip');
}
function completeTrip() {
  step('ontrip', 'done', park);
}
function resetDemo() {
  commit(function (w) {
    var f = freshWorld();
    ['taxi', 'trip', 'motion', 'ledger', 'balance', 'failNext', 'tariff', 'stops'].forEach(function (k) {
      w[k] = f[k];
    });
  });
}
function setSpeed(v) {
  commit(function (w) {
    w.speed = v;
    if (w.motion && S.path) {
      w.motion.d0 = driven();
      w.motion.start = now();
      w.motion.speed = v;
    }
  });
}
