// Settings, stops and the shared app state.
'use strict';

// The address of the Firebase Realtime Database that keeps every device in sync.
// Set it to '' to run on one device only.
var FIREBASE_URL = 'https://miit-hostel-link-default-rtdb.asia-southeast1.firebasedatabase.app';

var MAX_SEATS = 4,
  SPEED_MS = 8.33; // 30 km/h
var $ = function (s, r) {
  return (r || document).querySelector(s);
};
var $$ = function (s, r) {
  return Array.prototype.slice.call((r || document).querySelectorAll(s));
};
var rm = function (n) {
  return 'RM' + n.toFixed(2);
};
var sleep = function (ms) {
  return new Promise(function (r) {
    setTimeout(r, ms);
  });
};

var S = {
  stops: [
    { id: 'miit', name: 'UniKL MIIT', short: 'UniKL MIIT', lat: 3.1593343, lon: 101.7013095 },
    { id: 'ha', name: 'Residensi RAH', short: 'Residensi RAH', lat: 3.16097, lon: 101.70482 },
    { id: 'hb', name: 'Jalan Tandok', short: 'Jalan Tandok', lat: 3.12451, lon: 101.67333 },
    { id: 'hc', name: 'Jalan Pantai Endah', short: 'Jalan Pantai Endah', lat: 3.11979, lon: 101.66522 },
  ],
  tariff: { base: 1.5, perKm: 0.8, min: 2.0 },
  online: false,
  src: 'sim',
  taxi: { lat: 3.16, lon: 101.7025 },
  pax: null,
  trip: null,
  routes: { pickup: null, trip: null },
  remainingM: 0,
  path: null,
  ledger: [],
  card: { balance: 20 },
  wallet: 'TnG eWallet',
  failNext: false,
  payBusy: false,
};
var STOP_BY = function (id) {
  return S.stops.filter(function (s) {
    return s.id === id;
  })[0];
};
