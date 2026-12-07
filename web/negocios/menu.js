(function () {
  var b = document.getElementById('menuBtn'), m = document.getElementById('mmenu');
  b.addEventListener('click', function () { var open = m.hidden; m.hidden = !open; b.setAttribute('aria-expanded', String(open)); });
  m.addEventListener('click', function (e) { if (e.target.closest('a')) { m.hidden = true; b.setAttribute('aria-expanded', 'false'); } });
})();
