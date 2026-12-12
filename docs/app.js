(() => {
  'use strict';
  const albums = window.ALBUMS || [];
  const $ = (s, r = document) => r.querySelector(s);
  const pad = (n, l = 2) => String(n).padStart(l, '0');
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  /* ---------- UI SOUNDS (synthesized, console-menu style) ---------- */
  const sfx = (() => {
    let c;
    const ctx = () => {
      if (!c) { const A = window.AudioContext || window.webkitAudioContext; if (!A) return null; c = new A(); }
      if (c.state === 'suspended') c.resume();
      return c;
    };
    const tone = (f1, f2, d, type = 'sine', g = .1, delay = 0) => {
      const x = ctx(); if (!x) return;
      const t = x.currentTime + delay, o = x.createOscillator(), v = x.createGain();
      o.type = type;
      o.frequency.setValueAtTime(f1, t);
      o.frequency.exponentialRampToValueAtTime(f2, t + d);
      v.gain.setValueAtTime(0, t);
      v.gain.linearRampToValueAtTime(g, t + .005);
      v.gain.exponentialRampToValueAtTime(.0001, t + d);
      o.connect(v).connect(x.destination);
      o.start(t); o.stop(t + d + .03);
    };
    let last = 0;
    return {
      move:  () => { const n = performance.now(); if (n - last < 40) return; last = n; tone(1500, 1150, .05, 'sine', .035); },
      ok:    () => { tone(520, 800, .13, 'sine', .07); tone(1040, 1600, .15, 'triangle', .02, .02); },
      unlock: () => [523, 659, 784, 1047].forEach((f, i) => tone(f, f * 1.01, .22, 'sine', .05, i * .1)),
      back:  () => tone(760, 380, .13, 'sine', .06),
      play:  () => { tone(600, 900, .09, 'sine', .065); tone(900, 1350, .12, 'sine', .045, .07); },
      pause: () => { tone(900, 600, .09, 'sine', .065); tone(600, 400, .12, 'sine', .045, .07); },
      vol:   v => tone(500 + v * 900, 450 + v * 900, .035, 'sine', .025),
      warm:  ctx,
      ctx
    };
  })();
  // Browsers need one gesture before audio can start.
  const unlock = () => { sfx.warm(); hookVolume(); };
  addEventListener('pointerdown', unlock, { once: true });
  addEventListener('keydown', unlock, { once: true });

  // iOS/mobile ignore audio.volume, so music is routed through a Web Audio gain node.
  let gain = null, level = 1;
  function hookVolume() {
    if (gain) return;
    const x = sfx.ctx(); if (!x) return;
    try {
      gain = x.createGain();
      gain.gain.value = level;
      x.createMediaElementSource(audio).connect(gain).connect(x.destination);
      audio.volume = 1;
    } catch (e) { gain = null; }
  }

  // ONE audio element for the whole site: only one song can ever play.
  const audio = $('#audio'), screen = $('#screen'), playBtn = $('#play'), vol = $('#vol');
  // Albums with `secret: true` stay hidden until the unlock sequence is entered.
  let unlocked = false;
  try { unlocked = localStorage.getItem('cr-secret') === '1'; } catch (e) {}
  const open = a => !a.secret || unlocked;
  const tracks = [], first = [];
  function build() {
    tracks.length = 0; first.length = 0;
    albums.forEach((a, ai) => {
      first[ai] = tracks.length;
      if (open(a)) a.tracks.forEach(t => tracks.push({ title: t.title, src: t.src, album: a, ai, missing: false }));
    });
  }
  build();

  // Secret: NEXT, PREVIOUS, NEXT, PREVIOUS, PAUSE
  let seq = [];
  function hit(k) {
    seq.push(k); if (seq.length > 5) seq.shift();
    if (seq.join('') !== 'npnpx' || unlocked || !albums.some(a => a.secret)) return;
    seq = [];
    unlocked = true;
    try { localStorage.setItem('cr-secret', '1'); } catch (e) {}
    const src = cur >= 0 ? tracks[cur].src : null;
    build();
    cur = src ? tracks.findIndex(t => t.src === src) : -1;
    sfx.unlock();
    if (!booting) { view = -1; render(); }
  }
  let cur = -1, view = -1, auto = false, skips = 0;   // view -1 = album select, else album index

  /* ---------- CRT SCREEN ---------- */
  let booting = true, leaving = false;
  function render() {
    if (booting) {
      screen.innerHTML = '<div class="boot"><img src="logo.png" alt="CAROLINA SOUND"></div>';
      screen.scrollTop = 0;
      return;
    }
    if (view < 0) {
      screen.innerHTML = '<ul class="tracks">' + albums.map((a, ai) => !open(a) ? '' :
        `<li><button class="tile" data-a="${ai}">${esc(a.title)}</button></li>`).join('') + '</ul>';
    } else {
      const a = albums[view];
      screen.innerHTML = `<button class="back" data-a="-1" aria-label="BACK TO ALBUMS">&lt; ${esc(a.title)}</button><ul class="tracks">` +
        a.tracks.map((t, ti) => `<li><button class="track" data-i="${first[view] + ti}">${esc(t.title)}</button></li>`).join('') + '</ul>';
    }
    screen.scrollTop = 0;
    paintState();
  }

  const bootTimer = setTimeout(endBoot, matchMedia('(prefers-reduced-motion:reduce)').matches ? 1200 : 2800);
  function endBoot() {
    if (!booting || leaving) return;
    leaving = true; clearTimeout(bootTimer);
    const b = $('.boot', screen); if (b) b.classList.add('out');
    setTimeout(() => { booting = false; render(); }, 350);
  }

  screen.addEventListener('click', e => {
    if (booting) { endBoot(); return; }
    hit('o');
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.a !== undefined) {
      const a = +b.dataset.a;
      a < 0 ? sfx.back() : sfx.ok();
      view = a; render(); return;
    }
    const i = +b.dataset.i;
    sfx.ok();
    (i === cur && !tracks[i].missing) ? toggle() : load(i);
  });

  // Menu hover tick
  let hot = null;
  screen.addEventListener('mouseover', e => {
    const b = e.target.closest('button');
    if (b && b !== hot) { hot = b; sfx.move(); }
  });
  screen.addEventListener('mouseleave', () => { hot = null; });

  screen.addEventListener('keydown', e => {
    if ((e.key === 'Escape' || e.key === 'Backspace') && view >= 0) { sfx.back(); view = -1; render(); return; }
    const d = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key];
    if (!d) return;
    e.preventDefault();
    const bs = [...screen.querySelectorAll('button')], i = bs.indexOf(document.activeElement);
    const n = bs[i + d];
    if (n) { n.focus(); n.scrollIntoView({ block: 'nearest' }); sfx.move(); }
  });

  /* ---------- PLAYBACK ---------- */
  function load(i, isAuto = false) {
    if (!tracks.length) return;
    cur = (i + tracks.length) % tracks.length;
    auto = isAuto;
    const t = tracks[cur];
    audio.src = t.src;
    document.title = t.title + ' / CAROLINA RAPPER';
    if ('mediaSession' in navigator && window.MediaMetadata) {
      navigator.mediaSession.metadata = new MediaMetadata({ title: t.title, artist: 'CAROLINA RAPPER', album: t.album.title });
    }
    paintState();
    audio.play().catch(() => {});
  }
  const step = d => cur < 0 ? load(0) : load(cur + d);
  function toggle() {
    if (cur < 0) return load(0);
    audio.paused ? audio.play().catch(() => {}) : audio.pause();
  }

  function paintState() {
    const playing = !audio.paused;
    document.body.classList.toggle('playing', playing);
    $('#i-play').toggleAttribute('hidden', playing);
    $('#i-pause').toggleAttribute('hidden', !playing);
    playBtn.setAttribute('aria-label', playing ? 'PAUSE' : 'PLAY');
    screen.querySelectorAll('.track').forEach(b => {
      const i = +b.dataset.i;
      b.classList.toggle('on', i === cur);
      b.classList.toggle('miss', tracks[i].missing);
    });
    screen.querySelectorAll('.tile').forEach(b => b.classList.toggle('on', cur >= 0 && tracks[cur].ai === +b.dataset.a));
    if ('mediaSession' in navigator) navigator.mediaSession.playbackState = playing ? 'playing' : 'paused';
  }

  audio.addEventListener('play', () => { if (gain) sfx.ctx(); paintState(); });
  audio.addEventListener('pause', paintState);
  audio.addEventListener('playing', () => { auto = false; skips = 0; });
  audio.addEventListener('loadedmetadata', () => { if (cur >= 0) { tracks[cur].missing = false; paintState(); } });
  audio.addEventListener('ended', () => { load(cur + 1, true); });   // last track loops back to the first
  audio.addEventListener('error', () => {
    if (cur < 0) return;
    tracks[cur].missing = true;
    paintState();
    if (auto && ++skips < tracks.length) load(cur + 1, true);   // skip gaps during auto-advance only
  });

  const pressPlay = () => { if (audio.paused) { sfx.play(); hit('o'); } else { sfx.pause(); hit('x'); } toggle(); };
  playBtn.addEventListener('click', pressPlay);
  $('#prev').addEventListener('click', () => { sfx.ok(); hit('p'); step(-1); });
  $('#next').addEventListener('click', () => { sfx.ok(); hit('n'); step(1); });
  document.addEventListener('keydown', e => {
    if (booting) endBoot();
    if (e.code === 'Space' && !/^(INPUT|BUTTON|TEXTAREA)$/.test(document.activeElement.tagName)) { e.preventDefault(); pressPlay(); }
  });
  if ('mediaSession' in navigator) {
    const h = { play: () => audio.play(), pause: () => audio.pause(), previoustrack: () => step(-1), nexttrack: () => step(1) };
    for (const k in h) { try { navigator.mediaSession.setActionHandler(k, h[k]); } catch (e) {} }
  }

  /* ---------- VOLUME (vertical: up = louder) ---------- */
  const setVol = (x, tick) => {
    x = Math.min(1, Math.max(0, x));
    level = x;
    if (gain) gain.gain.value = x; else audio.volume = x;
    vol.style.setProperty('--f', x);
    vol.setAttribute('aria-valuenow', Math.round(x * 100));
    if (tick) sfx.vol(x);
    try { localStorage.setItem('cr-vol', x); } catch (e) {}
  };
  const fromY = y => { const r = vol.getBoundingClientRect(); setVol(1 - (y - r.top) / r.height, true); };
  let saved = 1;
  try { saved = parseFloat(localStorage.getItem('cr-vol')); } catch (e) {}
  setVol(isFinite(saved) ? saved : 1);
  vol.addEventListener('pointerdown', e => { vol.setPointerCapture(e.pointerId); fromY(e.clientY); });
  vol.addEventListener('pointermove', e => { if (vol.hasPointerCapture(e.pointerId)) fromY(e.clientY); });
  vol.addEventListener('keydown', e => {
    const d = { ArrowUp: .05, ArrowRight: .05, ArrowDown: -.05, ArrowLeft: -.05 }[e.key];
    if (d) { e.preventDefault(); setVol(level + d, true); }
  });

  /* ---------- PROGRESS ---------- */
  const seek = $('#seek');
  const time = $('#time');
  const mmss = s => pad(Math.floor(s / 60)) + ':' + pad(Math.floor(s % 60));
  const paintSeek = () => {
    const p = isFinite(audio.duration) && audio.duration > 0 ? audio.currentTime / audio.duration : 0;
    seek.style.setProperty('--p', p);
    seek.setAttribute('aria-valuenow', Math.round(p * 100));
    const ok = isFinite(audio.duration) && audio.duration > 0;
    if (!booting) time.textContent = ok ? mmss(audio.currentTime) + ' / -' + mmss(audio.duration - audio.currentTime) : '00:00 / -00:00';
  };
  const seekTo = x => {
    if (!isFinite(audio.duration)) return;
    const r = seek.getBoundingClientRect();
    audio.currentTime = Math.min(1, Math.max(0, (x - r.left) / r.width)) * audio.duration;
    paintSeek();
  };
  audio.addEventListener('timeupdate', paintSeek);
  audio.addEventListener('loadedmetadata', paintSeek);
  audio.addEventListener('emptied', paintSeek);
  seek.addEventListener('pointerdown', e => { seek.setPointerCapture(e.pointerId); seekTo(e.clientX); });
  seek.addEventListener('pointermove', e => { if (seek.hasPointerCapture(e.pointerId)) seekTo(e.clientX); });
  seek.addEventListener('keydown', e => {
    const d = { ArrowRight: 5, ArrowUp: 5, ArrowLeft: -5, ArrowDown: -5 }[e.key];
    if (d && isFinite(audio.duration)) { e.preventDefault(); audio.currentTime = Math.min(audio.duration, Math.max(0, audio.currentTime + d)); }
  });

  /* ---------- CLOCK ---------- */
  const clock = $('#clock');
  (function frame() {
    const d = new Date();
    clock.textContent = booting ? 'LOADING' : pad(d.getHours()) + ':' + pad(d.getMinutes()) + ':' + pad(d.getSeconds()) + ':' + pad(d.getMilliseconds(), 3);
    requestAnimationFrame(frame);
  })();

  render();
})();
