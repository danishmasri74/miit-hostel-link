// Shows the right screen for each trip stage.
'use strict';

function etaMin() {
  var t = S.trip,
    km = S.remainingM > 0 ? S.remainingM / 1000 : hav(S.taxi, t.stage === 'arriving' ? t.from : t.to) * 1.3;
  return Math.max(1, Math.round((km / 30) * 60));
}
var shownStage = '';
function render() {
  var t = S.trip,
    st = t ? t.stage : 'idle',
    is = function () {
      return [].indexOf.call(arguments, st) > -1;
    };
  var people = t ? t.seats + (t.seats > 1 ? ' seats' : ' seat') : '';
  var P = {
    requested: [
      'Finding your taxi',
      S.online ? 'Waiting for the driver to accept.' : 'No driver is online yet.',
    ],
    arriving: t && [etaMin() + ' min away', 'Your taxi is coming to ' + t.from.short + '.'],
    ontrip: t && [etaMin() + ' min left', 'On the way to ' + t.to.short + '.'],
    done: t && ['You have arrived', t.to.short],
    declined: ['Driver unavailable', 'You were not charged. Try again in a moment.'],
  }[st] || ['', ''];
  $('#sBook').hidden = st !== 'idle';
  $('#sTrip').hidden = !P[0];
  $('#pHead').textContent = P[0];
  $('#pMsg').textContent = P[1];
  $('#sPay').hidden = !is('pay', 'paid');
  $('#cardBal').textContent = rm(S.card.balance);
  $('#btnWallet').disabled = S.payBusy || st === 'paid';
  $('#pCancel').hidden = !is('requested', 'arriving', 'pay');
  $('#pNewRow').hidden = !is('done', 'declined');
  var rc = is('ontrip', 'done');
  $('#receipt').hidden = !rc;
  if (rc) {
    $('#stId').textContent = t.id;
    $('#stRoute').textContent = t.from.short + ' to ' + t.to.short;
    $('#stSeats').textContent = t.seats;
    $('#stMethod').textContent = t.paid.method;
    $('#stTime').textContent = t.paid.at.toLocaleString([], {
      day: 'numeric',
      month: 'short',
      hour: 'numeric',
      minute: '2-digit',
    });
    $('#stTotal').textContent = rm(t.fare);
  }
  /* driver */
  var D =
    !S.online && is('requested')
      ? ['A trip is waiting', 'Go online to accept it.']
      : {
          requested: t && [
            t.from.short + ' to ' + t.to.short,
            people + ', ' + t.km.toFixed(1) + ' km, ' + rm(t.fare),
          ],
          arriving: t && [etaMin() + ' min to pickup', t.from.short + ', ' + people],
          pay: t && ['Collect ' + rm(t.fare), people + '. Waiting for payment.'],
          paid: t && ['Paid ' + rm(t.fare), 'Boarding validated, ' + people + '.'],
          ontrip: t && [etaMin() + ' min left', 'To ' + t.to.short + ', ' + people],
          done: t && ['Trip complete', rm(t.fare) + ' added to takings.'],
        }[st] || (S.online ? ['Waiting for a trip', ''] : ['You are offline', '']);
  $('#dHead').textContent = D[0];
  $('#dStatus').textContent = D[1];
  $('#job').className = st === 'requested' ? 'call' : st === 'paid' ? 'ok' : '';
  $('#onTxt').textContent = S.online ? 'Online' : 'Offline';
  $('#reqActs').hidden = st !== 'requested' || !S.online;
  $('#onActs').hidden = S.online || !is('idle', 'requested', 'done', 'declined');
  var dev = S.src === 'device';
  $('#btnArrived').hidden = st !== 'arriving';
  $('#btnStart').hidden = st !== 'paid';
  $('#btnComplete').hidden = st !== 'ontrip';
  $('#gpsActs').hidden = !(dev && is('arriving', 'paid', 'ontrip'));
  var n = is('arriving', 'pay', 'paid', 'ontrip') ? t.seats : 0;
  $$('#seatRow .seat').forEach(function (x, i) {
    x.classList.toggle('on', i < n);
  });
  $('#seatRow').setAttribute('aria-label', n + ' of ' + MAX_SEATS + ' seats booked');
  /* a dot on the tab of whoever has to act next */
  $('#tDriver').classList.toggle('due', st === 'requested');
  $('#tPassenger').classList.toggle('due', st === 'pay');
  $$('#stopEd input').forEach(function (i) {
    i.disabled = !!activeTrip();
  });
  if (shownStage !== st) {
    shownStage = st;
    $('#pPanel').scrollTop = 0;
    $('#dPanel').scrollTop = 0;
  }
}

function showTab(name) {
  if (['passenger', 'driver', 'fares'].indexOf(name) < 0) name = 'passenger';
  document.body.dataset.tab = name;
  $$('#tabs button').forEach(function (b) {
    b.setAttribute('aria-selected', String(b.dataset.tab === name));
  });
  ensureView('p', '#pMap');
  ensureView('d', '#dMap');
  if (location.hash !== '#' + name) {
    try {
      history.replaceState(null, '', '#' + name);
    } catch (e) {}
  }
}
function setSeats(n) {
  S.seats = n;
  $('#seatN').textContent = n;
  $('#seatW').textContent = n > 1 ? 'seats' : 'seat';
  $$('#seatPick .seat').forEach(function (x, i) {
    x.classList.toggle('on', i < n);
    x.firstChild.checked = i === n - 1;
  });
  quote();
}
