// Touch 'n Go card and e-wallet payment.
'use strict';

var actx = null;
function beep(ok) {
  try {
    actx = actx || new (window.AudioContext || window.webkitAudioContext)();
    var o = actx.createOscillator(),
      g = actx.createGain();
    o.frequency.value = ok ? 880 : 220;
    o.type = 'sine';
    g.gain.value = 0.08;
    o.connect(g);
    g.connect(actx.destination);
    o.start();
    o.stop(actx.currentTime + (ok ? 0.15 : 0.35));
  } catch (e) {}
}

var WAVES = '<path d="M24 50a17 17 0 0 1 0-24M36 60a31 31 0 0 0 0-44M50 68a44 44 0 0 0 0-60"/>'.replace(
    'M24 50a17 17 0 0 1 0-24',
    'M22 50a17 17 0 0 0 0-24',
  ),
  TICK = '<path d="M14 40l17 17 32-37"/>',
  CROSS = '<path d="M20 20l36 36M56 20 20 56"/>';
function reader(cls, text) {
  $('#btnTap').className = 'reader' + (cls ? ' ' + cls : '');
  $('#vText').textContent = text;
  $('#vIcon').innerHTML = cls === 'ok' ? TICK : cls === 'err' ? CROSS : WAVES;
}
function walletMsg(text, bad) {
  $('#wText').textContent = text;
  $('#wText').className = bad ? 'err' : '';
}
function prepPay() {
  var t = S.trip;
  if (!t) return;
  S.payBusy = false;
  $$('.fareDue').forEach(function (e) {
    e.textContent = rm(t.fare);
  });
  reader('', 'Tap card');
  walletMsg('');
  $('#reload').hidden = true;
  drawQR($('#qr'), 'DEMO-PAY|' + t.id + '|' + t.fare.toFixed(2) + '|' + S.wallet);
}
// The payment, the balance and the ledger record change together, or not at all.
function completePayment(t, method, byCard) {
  return commit(function (w) {
    if (!w.trip || w.trip.id !== t.id || w.trip.stage !== 'pay') return false;
    if (byCard) {
      if (w.balance + 0.001 < t.fare) return false;
      w.balance = Math.round((w.balance - t.fare) * 100) / 100;
    }
    var at = now();
    w.trip.stage = 'paid';
    w.trip.paid = { method: method, at: at };
    w.ledger.unshift({
      id: t.id,
      time: new Date(at).toISOString(),
      from: t.from.short,
      to: t.to.short,
      seats: t.seats,
      amount: t.fare,
      method: method,
    });
  });
}
function takeFail() {
  if (!S.failNext) return false;
  commit(function (w) {
    w.failNext = false;
  });
  return true;
}
function stillPaying(t) {
  return S.trip && S.trip.id === t.id && S.trip.stage === 'pay';
}
function tapCard() {
  var t = S.trip;
  if (!t || t.stage !== 'pay' || S.payBusy) return; // a second tap while reading is ignored
  S.payBusy = true;
  render();
  reader('read', 'Reading card');
  sleep(800).then(function () {
    S.payBusy = false;
    if (!stillPaying(t)) return;
    if (takeFail()) {
      beep(false);
      reader('err', 'Card not read. Tap again');
      render();
      return;
    }
    if (S.card.balance + 0.001 < t.fare) {
      beep(false);
      reader('err', 'Not enough balance. ' + rm(t.fare - S.card.balance) + ' short');
      $('#reload').hidden = false;
      render();
      return;
    }
    completePayment(t, "Touch 'n Go card", true).then(function (ok) {
      if (ok) beep(true);
      else if (stillPaying(t)) reader('err', 'Card not read. Tap again');
    });
  });
}
function approveWallet() {
  var t = S.trip;
  if (!t || t.stage !== 'pay' || S.payBusy) return;
  S.payBusy = true;
  render();
  walletMsg('Waiting for ' + S.wallet);
  sleep(1300).then(function () {
    S.payBusy = false;
    if (!stillPaying(t)) return;
    if (takeFail()) {
      beep(false);
      walletMsg(S.wallet + ' declined the payment. You were not charged.', true);
      render();
      return;
    }
    completePayment(t, 'E-wallet (' + S.wallet + ')', false).then(function (ok) {
      if (ok) beep(true);
      else if (stillPaying(t)) {
        walletMsg('No answer from ' + S.wallet + '. You were not charged.', true);
        render();
      }
    });
  });
}
function reloadCard(amount) {
  commit(function (w) {
    w.balance = Math.round((w.balance + amount) * 100) / 100;
  }).then(function () {
    if (!S.trip || S.trip.stage !== 'pay') return;
    var ok = S.card.balance >= S.trip.fare;
    reader(ok ? '' : 'err', ok ? 'Tap card' : 'Still ' + rm(S.trip.fare - S.card.balance) + ' short');
    $('#reload').hidden = ok;
  });
}
function drawQR(canvas, text) {
  var ctx = canvas.getContext('2d'),
    size = canvas.width,
    n = 0,
    dark = null;
  try {
    if (typeof qrcode === 'function') {
      var q = qrcode(0, 'M');
      q.addData(text);
      q.make();
      n = q.getModuleCount();
      dark = function (r, c) {
        return q.isDark(r, c);
      };
    }
  } catch (e) {
    dark = null;
  }
  if (!dark) {
    n = 25;
    var seed = 0;
    for (var i = 0; i < text.length; i++) seed = (seed * 31 + text.charCodeAt(i)) >>> 0;
    var fin = function (r, c, r0, c0) {
      var a = r - r0,
        b = c - c0;
      if (a < 0 || b < 0 || a > 6 || b > 6) return null;
      return a === 0 || a === 6 || b === 0 || b === 6 || (a >= 2 && a <= 4 && b >= 2 && b <= 4);
    };
    dark = function (r, c) {
      var f = fin(r, c, 0, 0);
      if (f === null) f = fin(r, c, 0, n - 7);
      if (f === null) f = fin(r, c, n - 7, 0);
      if (f !== null) return f;
      return (((r * 73856093) ^ (c * 19349663) ^ seed) >>> 0) % 3 === 0;
    };
  }
  var m = Math.floor(size / (n + 2)),
    off = Math.floor((size - m * n) / 2);
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, size, size);
  ctx.fillStyle = '#000';
  for (var r = 0; r < n; r++)
    for (var c = 0; c < n; c++) if (dark(r, c)) ctx.fillRect(off + c * m, off + r * m, m, m);
}
