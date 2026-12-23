// One shared state for everyone who has the page open.
// With FIREBASE_URL set, it lives in a Firebase Realtime Database. Without it, it stays in this browser.
'use strict';

var STAGES = ['requested', 'arriving', 'pay', 'paid', 'ontrip', 'done', 'declined'];
var me = Math.random().toString(36).slice(2, 10);
var room = null,
  live = false,
  clockOffset = 0;

function now() {
  return Date.now() + clockOffset;
}
function copy(x) {
  return JSON.parse(JSON.stringify(x));
}
function point(p) {
  return { lat: p.lat, lon: p.lon };
}

var FIRST_STOPS = copy(S.stops),
  FIRST_TARIFF = copy(S.tariff);
function freshWorld() {
  return {
    online: false,
    src: 'sim',
    gpsBy: '',
    speed: 8,
    taxi: { lat: 3.16, lon: 101.7025 },
    pax: null,
    trip: null,
    motion: null,
    ledger: [],
    balance: 20,
    failNext: false,
    tariff: copy(FIRST_TARIFF),
    stops: copy(FIRST_STOPS),
  };
}
var world = freshWorld();

// The database leaves out empty values, and anyone can write to it, so check everything that comes back.
function tidy(raw) {
  var w = freshWorld(),
    r = raw || {};
  var num = function (x) {
    return typeof x === 'number' && isFinite(x);
  };
  var isPoint = function (p) {
    return !!p && num(p.lat) && num(p.lon) && Math.abs(p.lat) <= 90 && Math.abs(p.lon) <= 180;
  };
  var list = function (x) {
    return x && typeof x === 'object' ? Object.values(x) : [];
  };
  w.online = r.online === true;
  w.failNext = r.failNext === true;
  if (r.src === 'device') w.src = 'device';
  if (typeof r.gpsBy === 'string') w.gpsBy = r.gpsBy;
  if (num(r.speed) && r.speed > 0) w.speed = r.speed;
  if (num(r.balance)) w.balance = r.balance;
  if (isPoint(r.taxi)) w.taxi = point(r.taxi);
  if (isPoint(r.pax)) w.pax = { lat: r.pax.lat, lon: r.pax.lon, by: String(r.pax.by) };
  if (r.tariff && num(r.tariff.base) && num(r.tariff.perKm) && num(r.tariff.min)) w.tariff = r.tariff;
  list(r.stops).forEach(function (s, i) {
    if (w.stops[i] && isPoint(s) && typeof s.short === 'string') {
      w.stops[i].lat = s.lat;
      w.stops[i].lon = s.lon;
      w.stops[i].name = w.stops[i].short = s.short;
    }
  });
  w.ledger = list(r.ledger).filter(function (e) {
    return e && num(e.amount) && typeof e.method === 'string' && typeof e.time === 'string';
  });
  var t = r.trip;
  if (t && STOP_BY(t.from) && STOP_BY(t.to) && STAGES.indexOf(t.stage) > -1 && num(t.fare) && num(t.km)) {
    var needsPaid = ['paid', 'ontrip', 'done'].indexOf(t.stage) > -1;
    if (!needsPaid || (t.paid && num(t.paid.at))) w.trip = t;
  }
  var m = r.motion;
  if (w.trip && m && typeof m.path === 'string' && num(m.start) && num(m.d0) && num(m.speed)) w.motion = m;
  return w;
}

// Every change goes through here. `change` edits the state it is given, or returns false to refuse.
// Online this is a database transaction, so two devices can never both pay for, accept or book the same trip.
function commit(change) {
  if (live) {
    return room
      .transaction(function (raw) {
        var w = tidy(raw);
        return change(w) === false ? undefined : w;
      })
      .then(
        function (r) {
          return r.committed;
        },
        function () {
          return false;
        },
      );
  }
  var w = copy(world);
  if (change(w) === false) return Promise.resolve(false);
  world = w;
  if (!FIREBASE_URL) saveLedger();
  applyWorld();
  return Promise.resolve(true);
}

var shown = { trip: '', ledger: '', fares: '' };
// Show the shared state on this screen.
function applyWorld() {
  var w = world,
    old = S.trip;
  applyFares(w);
  S.online = w.online;
  S.src = w.src;
  S.failNext = w.failNext;
  S.card.balance = w.balance;
  S.ledger = w.ledger;
  S.trip = w.trip
    ? Object.assign({}, w.trip, {
        from: STOP_BY(w.trip.from),
        to: STOP_BY(w.trip.to),
        paid: w.trip.paid ? { method: w.trip.paid.method, at: new Date(w.trip.paid.at) } : null,
      })
    : null;
  readMotion(w.motion);
  // After arriving you are at the drop-off, so the next booking starts from there.
  if (old && old.stage === 'done' && !S.trip && S.ledger.length) {
    $('#pFrom').value = old.to.id;
    $('#pTo').value = old.from.id;
  }
  $('#dOnline').checked = S.online;
  $('#failNext').checked = S.failNext;
  $('#dSpeed').value = String(w.speed);
  $('#dSrc').value = S.src;
  checkGPSOwner();
  place();

  var st = S.trip ? S.trip.stage : 'idle',
    k = (S.trip ? S.trip.id : '') + '|' + st + '|' + !!S.path,
    before = shown.trip.split('|');
  if (k !== shown.trip) {
    shown.trip = k;
    S.routes.pickup = st === 'arriving' && S.path ? S.path.pts : null;
    if ((st === 'pay' || st === 'paid') && (before[0] !== S.trip.id || before[1] === 'arriving')) prepPay();
    if (st === 'paid' && before[1] !== 'paid') {
      reader('ok', 'Paid. You can board');
      walletMsg('Paid. You can board');
      $('#reload').hidden = true;
    }
    if (st === 'idle') quote();
    drawRoutes();
    showRoute();
  }
  var l = JSON.stringify(S.ledger);
  if (l !== shown.ledger) {
    shown.ledger = l;
    renderLedger();
  }
  render();
  keepGoing();
}

function say(text) {
  $('#live').textContent = text;
}
function loadScript(src) {
  return new Promise(function (ok, bad) {
    var s = document.createElement('script');
    s.src = src;
    s.onload = ok;
    s.onerror = bad;
    document.head.appendChild(s);
  });
}
function startSync() {
  if (!FIREBASE_URL) return;
  var sdk = 'https://www.gstatic.com/firebasejs/10.14.1/firebase-';
  say('Connecting');
  setTimeout(function () {
    if (!live) say('Not connected, this device only');
  }, 10000);
  loadScript(sdk + 'app-compat.js')
    .then(function () {
      return loadScript(sdk + 'database-compat.js');
    })
    .then(function () {
      firebase.initializeApp({ databaseURL: FIREBASE_URL });
      var db = firebase.database();
      db.ref('.info/serverTimeOffset').on('value', function (s) {
        clockOffset = s.val() || 0;
      });
      db.ref('.info/connected').on('value', function (s) {
        if (live) say(s.val() ? 'Live' : 'Reconnecting');
      });
      room = db.ref('room');
      room.on(
        'value',
        function (s) {
          if (!live) say('Live');
          live = true;
          world = tidy(s.val());
          applyWorld();
        },
        function () {
          live = false;
          say('Not connected, this device only');
        },
      );
    })
    .catch(function () {
      say('Not connected, this device only');
    });
}
