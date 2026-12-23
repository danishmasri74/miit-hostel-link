// Starts the app and connects the buttons.
'use strict';

(function init() {
  var SEAT =
    '<svg viewBox="0 0 36 46" aria-hidden="true"><rect x="12" y="3" width="12" height="6" rx="2.500"/><rect x="7" y="11" width="22" height="19" rx="4"/><rect x="3" y="33" width="30" height="9" rx="3.500"/></svg>';
  S.seats = 1;
  for (var i = 1; i <= MAX_SEATS; i++) {
    var l = document.createElement('label');
    l.className = 'seat';
    l.innerHTML =
      '<input type="radio" name="seats" value="' +
      i +
      '" aria-label="' +
      i +
      (i > 1 ? ' seats' : ' seat') +
      '">' +
      SEAT;
    $('#seatPick').appendChild(l);
    var d = document.createElement('div');
    d.className = 'seat';
    d.innerHTML = SEAT;
    $('#seatRow').appendChild(d);
  }
  fillSelects(false);
  ['TnG eWallet', 'GrabPay', 'Boost', 'ShopeePay', 'MAE'].forEach(function (w) {
    $('#walletSel').add(new Option(w, w));
  });
  if (!FIREBASE_URL) loadLedger();
  buildStopEditor();
  setSeats(1);
  applyWorld();
  var on = function (s, e, fn) {
    $(s).addEventListener(e, fn);
  };
  on('#seatPick', 'change', function (e) {
    setSeats(+e.target.value);
  });
  on('#tabs', 'click', function (e) {
    var b = e.target.closest('button');
    if (b) showTab(b.dataset.tab);
  });
  window.addEventListener('hashchange', function () {
    showTab(location.hash.slice(1));
  });
  window.addEventListener('resize', function () {
    showTab(document.body.dataset.tab);
  });
  var routeChanged = function () {
    place();
    quote();
    showRoute();
  };
  on('#pFrom', 'change', routeChanged);
  on('#pTo', 'change', routeChanged);
  on('#pSwap', 'click', function () {
    var a = $('#pFrom').value;
    $('#pFrom').value = $('#pTo').value;
    $('#pTo').value = a;
    routeChanged();
  });
  on('#pBook', 'click', requestRide);
  on('#pCancel', 'click', cancelTrip);
  on('#pNew', 'click', newTrip);
  on('#btnLoc', 'click', togglePaxGPS);
  var payBy = function (w) {
    if (S.payBusy || (S.trip && S.trip.stage === 'paid')) return;
    $('#tabCard').setAttribute('aria-selected', String(!w));
    $('#tabWallet').setAttribute('aria-selected', String(w));
    $('#payCard').hidden = w;
    $('#payWallet').hidden = !w;
  };
  on('#tabCard', 'click', function () {
    payBy(false);
  });
  on('#tabWallet', 'click', function () {
    payBy(true);
  });
  on('#btnTap', 'click', tapCard);
  on('#btnWallet', 'click', approveWallet);
  on('#walletSel', 'change', function () {
    S.wallet = this.value;
    if (S.trip && S.trip.stage === 'pay' && !S.payBusy) prepPay();
  });
  on('#reload', 'click', function (e) {
    var a = +e.target.dataset.amt;
    if (a) reloadCard(a);
  });
  var goOnline = function (v) {
    commit(function (w) {
      w.online = v;
    });
  };
  on('#dOnline', 'change', function () {
    goOnline(this.checked);
  });
  on('#btnOnline', 'click', function () {
    goOnline(true);
  });
  on('#dSrc', 'change', function () {
    setSrc(this.value);
  });
  on('#dSpeed', 'change', function () {
    setSpeed(+this.value || 8);
  });
  on('#btnAccept', 'click', acceptTrip);
  on('#btnDecline', 'click', declineTrip);
  on('#btnArrived', 'click', arrivedPickup);
  on('#btnStart', 'click', startTrip);
  on('#btnComplete', 'click', completeTrip);
  on('#failNext', 'change', function () {
    var v = this.checked;
    commit(function (w) {
      w.failNext = v;
    });
  });
  on('#btnReset', 'click', resetDemo);
  ['#tBase', '#tKm', '#tMin'].forEach(function (s) {
    on(s, 'input', readTariff);
  });
  showTab(location.hash.slice(1) || 'passenger');
  showRoute();
  prefetchAll();
  startSync();
})();
