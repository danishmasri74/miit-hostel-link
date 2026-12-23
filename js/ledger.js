// Paid trip records and the driver's takings.
'use strict';

function loadLedger() {
  try {
    var s = localStorage.getItem('miit-hostel-ledger');
    if (s) {
      var a = JSON.parse(s);
      if (Array.isArray(a)) world.ledger = a;
    }
  } catch (e) {}
}
function saveLedger() {
  try {
    localStorage.setItem('miit-hostel-ledger', JSON.stringify(world.ledger));
  } catch (e) {}
}
function renderLedger() {
  var ul = $('#ledgerBody');
  ul.textContent = '';
  var card = 0,
    wal = 0;
  S.ledger.forEach(function (e) {
    var c = e.method.indexOf('card') > -1;
    if (c) card += e.amount;
    else wal += e.amount;
    var li = document.createElement('li');
    [
      e.from + ' to ' + e.to,
      e.amount.toFixed(2),
      new Date(e.time).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) +
        ', ' +
        e.seats +
        (e.seats > 1 ? ' seats, ' : ' seat, ') +
        (c ? "Touch 'n Go card" : e.method.replace(/^E-wallet \(|\)$/g, '')),
    ].forEach(function (x, i) {
      var s = document.createElement(i === 1 ? 'b' : 'span');
      if (i === 2) s.className = 'sub';
      s.textContent = x;
      li.appendChild(s);
    });
    ul.appendChild(li);
  });
  var n = S.ledger.length;
  $('#sumCard').textContent = rm(card);
  $('#sumWallet').textContent = rm(wal);
  $('#sumTotal').textContent = rm(card + wal);
  $('#sumTrips').textContent = n + (n === 1 ? ' paid trip' : ' paid trips');
}
