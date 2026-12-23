// Device GPS for the passenger and the driver.
'use strict';

var watchP = null,
  watchD = null;
function watchGPS(onPos, onErr) {
  if (!('geolocation' in navigator)) {
    onErr('This browser has no location support.');
    return null;
  }
  try {
    return navigator.geolocation.watchPosition(
      function (p) {
        onPos({ lat: p.coords.latitude, lon: p.coords.longitude, acc: p.coords.accuracy });
      },
      function (e) {
        onErr(e.message, e.code);
      },
      { enableHighAccuracy: true, maximumAge: 2000, timeout: 15000 },
    );
  } catch (e) {
    onErr('Location is not available in this view.');
    return null;
  }
}
function locSay(t) {
  $('#locMsg').textContent = t;
  $('#locMsg').hidden = !t;
}
// Send at most one position a second, and always the latest one.
function everySecond(fn) {
  var timer = null,
    last = 0,
    p = null;
  return function (pos) {
    p = pos;
    if (timer) return;
    timer = setTimeout(
      function () {
        timer = null;
        last = Date.now();
        fn(p);
      },
      Math.max(0, last + 1000 - Date.now()),
    );
  };
}
var paxMine = false,
  taxiMine = false;
var sendPax = everySecond(function (p) {
  if (watchP === null) return;
  commit(function (w) {
    w.pax = { lat: p.lat, lon: p.lon, by: me };
  });
});
// With device GPS, the taxi has arrived when it is within 60 m of the stop.
var sendTaxi = everySecond(function (p) {
  if (watchD === null) return;
  commit(function (w) {
    if (w.src !== 'device' || w.gpsBy !== me) return false;
    w.taxi = point(p);
    var t = w.trip;
    if (!t) return;
    if (t.stage === 'arriving' && hav(p, STOP_BY(t.from)) < 0.06) t.stage = 'pay';
    else if (t.stage === 'ontrip' && hav(p, STOP_BY(t.to)) < 0.06) t.stage = 'done';
  });
});
function stopPaxWatch() {
  if (watchP !== null) navigator.geolocation.clearWatch(watchP);
  watchP = null;
  paxMine = false;
  $('#btnLoc').textContent = 'Use my GPS';
}
function stopTaxiWatch() {
  if (watchD !== null) navigator.geolocation.clearWatch(watchD);
  watchD = null;
  taxiMine = false;
}
// Only one device at a time gives the passenger's or the taxi's position. If another takes over, this one stops.
function checkGPSOwner() {
  var p = world.pax && world.pax.by === me,
    d = world.src === 'device' && world.gpsBy === me;
  if (paxMine && world.pax && !p) {
    stopPaxWatch();
    locSay('Another device is now sharing the passenger position.');
  }
  if (taxiMine && !d) {
    stopTaxiWatch();
    dSay('');
  }
  paxMine = watchP !== null && (paxMine || !!p);
  taxiMine = watchD !== null && (taxiMine || d);
}
function togglePaxGPS() {
  var off = function () {
    stopPaxWatch();
    if (live) room.child('pax').onDisconnect().cancel();
    commit(function (w) {
      if (!w.pax || w.pax.by !== me) return false;
      w.pax = null;
    });
  };
  if (watchP !== null) {
    off();
    locSay('');
    return;
  }
  var got = false,
    seen = live ? ' Everyone with this link can see it.' : '';
  locSay('Asking for your location.' + seen);
  if (live) room.child('pax').onDisconnect().remove();
  watchP = watchGPS(
    function (p) {
      sendPax(p);
      $('#btnLoc').textContent = 'Stop using GPS';
      locSay('Accurate to about ' + Math.round(p.acc) + ' m.' + seen);
      got = true;
    },
    function (m, code) {
      if (got && code !== 1) {
        locSay('GPS signal lost. Waiting for it to return.');
        return;
      }
      off();
      locSay('GPS is not available. Your marker stays at the pickup stop.');
    },
  );
}
function dSay(t) {
  $('#dGpsMsg').textContent = t;
  $('#dGpsMsg').hidden = !t;
}
function useSim() {
  stopTaxiWatch();
  if (live) {
    room.child('src').onDisconnect().cancel();
    room.child('gpsBy').onDisconnect().cancel();
  }
  return commit(function (w) {
    w.src = 'sim';
    w.gpsBy = '';
  });
}
function setSrc(v) {
  if (v !== 'device') {
    dSay('');
    useSim();
    return;
  }
  var got = false;
  dSay('Asking for your location');
  // If this device leaves, the simulated drive takes over so the trip is not stuck.
  if (live) {
    room.child('src').onDisconnect().set('sim');
    room.child('gpsBy').onDisconnect().set('');
  }
  commit(function (w) {
    park(w);
    w.src = 'device';
    w.gpsBy = me;
  }).then(function () {
    watchD = watchGPS(
      function (p) {
        sendTaxi(p);
        got = true;
        dSay('Accurate to about ' + Math.round(p.acc) + ' m. Arrival is detected within 60 m of a stop.');
      },
      function (m, code) {
        if (got && code !== 1) {
          dSay('GPS signal lost. Waiting for it to return.');
          return;
        }
        useSim();
        dSay('GPS is not available. Using the simulated drive.');
      },
    );
    checkGPSOwner();
  });
}
