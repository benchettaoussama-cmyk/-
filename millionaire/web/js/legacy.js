/* يعمل على أي متصفح مهما كان قديماً: ينبّه بدل شاشة سوداء. */
setTimeout(function () {
  var s = document.getElementById('screen');
  if (s && !s.firstChild) {
    s.innerHTML = '<p style="padding:3rem 1.5rem;text-align:center;font-size:1.3rem;line-height:1.9">متصفح هذا الجهاز قديم ولا يستطيع تشغيل اللعبة.<br>حدّث Google Chrome و Android System WebView من متجر Play ثم أعد المحاولة.</p>';
  }
}, 6000);
