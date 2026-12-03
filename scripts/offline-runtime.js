// Inlined in each HTML document so downloads and data URLs remain self-contained.
const gmRuntime = (() => {
  function connectAudioOutput(ctx, source) {
    // Preserve quiet transients and leave at least 1 dBFS of sample headroom at the output.
    const guard = ctx.createWaveShaper();
    const curve = new Float32Array(2049);
    for (let i = 0; i < curve.length; i++) {
      const x = 2 * i / (curve.length - 1) - 1;
      const level = Math.abs(x);
      curve[i] = level <= .72 ? x : Math.sign(x) * (.72 + .16 * Math.tanh((level - .72) / .16));
    }
    guard.curve = curve;
    source.connect(guard);
    guard.connect(ctx.destination);
  }
  function preference(key, fallback) {
    try { return localStorage.getItem(key) || fallback; } catch { return fallback; }
  }
  const eco = preference('gm_quality', 'ultra') === 'eco';
  const haptics = () => preference('gm_haptic', 'on') === 'on';
  function registerOfflineUpdates() {
    const workers = navigator.serviceWorker;
    if (!workers) return;
    let controller = workers.controller;
    let updateShown = false;
    workers.addEventListener('controllerchange', () => {
      const previous = controller;
      controller = workers.controller;
      if (!previous || !controller || previous === controller || window.top !== window) return;
      if (updateShown) return;
      updateShown = true;
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = 'Yeni sürüm hazır · Yenile';
      button.style.cssText = 'position:fixed;z-index:2147483647;right:max(1rem,env(safe-area-inset-right));bottom:max(1rem,env(safe-area-inset-bottom));padding:.75rem 1rem;border:1px solid #eab308;border-radius:.75rem;background:#121725;color:#fff;font:600 14px system-ui;cursor:pointer';
      button.onclick = () => location.reload();
      document.body.append(button);
    });
    workers.register('./sw.js', {updateViaCache:'none'}).then(registration => {
      if (window.top !== window) return;
      let lastCheck = -Infinity;
      function check() {
        if (document.hidden || navigator.onLine === false || performance.now() - lastCheck < 60000) return;
        lastCheck = performance.now();
        registration.update().catch(() => {});
      }
      // Registration already starts a first install when there is no active release.
      if (registration.active) check();
      document.addEventListener('visibilitychange', check);
      window.addEventListener('online', check);
      window.addEventListener('pageshow', check);
      window.setInterval(check, 60 * 60 * 1000);
    }).catch(() => {});
  }
  function setupControls() {
    const panel = document.querySelector('#modalSettings .modal-card, #modalCareer .modal-card');
    if (panel) {
      const row = document.createElement('div');
      row.className = 'opt-grid';
      const quality = document.createElement('button');
      quality.className = 'opt-btn';
      quality.textContent = eco ? 'Eko 3B' : 'Ultra 3B';
      quality.title = 'Çizim profilini değiştir';
      quality.onclick = () => {
        try { localStorage.setItem('gm_quality', eco ? 'ultra' : 'eco'); location.reload(); }
        catch { quality.textContent = 'Tercih kaydedilemedi'; }
      };
      const vibration = document.createElement('button');
      vibration.className = 'opt-btn';
      const sync = () => vibration.textContent = 'Titreşim ' + (haptics() ? 'açık' : 'kapalı');
      vibration.onclick = () => {
        try { localStorage.setItem('gm_haptic', haptics() ? 'off' : 'on'); sync(); }
        catch { vibration.textContent = 'Tercih kaydedilemedi'; }
      };
      sync();
      row.append(quality, vibration);
      panel.append(row);
    }
    let active = null, opener = null;
    const modals = Array.from(document.querySelectorAll('.modal-backdrop'));
    function buttons(modal) {
      return Array.from(modal.querySelectorAll('button, input, textarea, select, [tabindex="0"]'))
        .filter(el => !el.disabled && el.getClientRects().length);
    }
    const observer = new MutationObserver(() => {
      const modal = modals.find(el => el.classList.contains('open'));
      if (modal === active) return;
      if (modal) {
        if (!active) opener = document.activeElement;
        buttons(modal)[0]?.focus();
      } else if (opener) opener.focus();
      active = modal;
    });
    modals.forEach(modal => {
      modal.setAttribute('role', 'dialog');
      modal.setAttribute('aria-modal', 'true');
      modal.setAttribute('aria-label', modal.querySelector('.modal-title')?.textContent || 'Seçenekler');
      observer.observe(modal, {attributes:true, attributeFilter:['class']});
    });
    document.addEventListener('keydown', event => {
      if (event.key !== 'Tab' || !active) return;
      const items = buttons(active);
      const end = event.shiftKey ? items[0] : items.at(-1);
      if (end && (document.activeElement === end || !active.contains(document.activeElement))) {
        event.preventDefault();
        (event.shiftKey ? items.at(-1) : items[0]).focus();
      }
    });
    if (location.protocol === 'https:' || (location.protocol === 'http:' && window.isSecureContext)) {
      const manifest = document.createElement('link');
      manifest.rel = 'manifest';
      manifest.href = './manifest.webmanifest';
      document.head.append(manifest);
      registerOfflineUpdates();
    }
  }
  document.addEventListener('DOMContentLoaded', setupControls);
  function session(id, capture, restore, start, notice) {
    const key = 'gm_session_' + id;
    let previous = preference(key, ''), ready = false, failed = false;
    let revision = 0;
    function unavailable() {
      if (!failed) notice('Maç kaydedilemedi. Depolama alanını kontrol edin.');
      failed = true;
    }
    function save(event) {
      if (!ready || failed) return;
      try {
        const state = capture();
        if (!state) return;
        const revisionToSave = ++revision;
        const value = JSON.stringify({version:1, game:id, state}, (_, v) =>
          ArrayBuffer.isView(v) || v instanceof Set ? Array.from(v) : v);
        if (value === previous) return;
        function commit() {
          if (failed || revisionToSave !== revision) return;
          if ((localStorage.getItem(key) || '') !== previous) {
            failed = true;
            notice('Başka sekme maçı kaydetti. Bu sekmede otomatik kayıt durdu.');
            return;
          }
          localStorage.setItem(key, value);
          previous = value;
        }
        // Flush synchronously when the document is about to be discarded.
        if (event?.type === 'pagehide' || !navigator.locks) commit();
        else navigator.locks.request(key, commit).catch(unavailable);
      } catch { unavailable(); }
    }
    window.addEventListener('pagehide', save);
    document.addEventListener('visibilitychange', () => { if (document.hidden) save(); });
    function begin() { start(); ready = true; save(); }
    let backup;
    try { backup = JSON.parse(previous); } catch {}
    if (!previous) begin();
    else {
      const dialog = document.createElement('dialog');
      dialog.className = 'gm-resume';
      const title = document.createElement('h2');
      title.textContent = 'Kayıtlı maç';
      const resume = document.createElement('button'), fresh = document.createElement('button');
      resume.textContent = 'Maça devam et';
      fresh.textContent = 'Yeni maç';
      resume.disabled = backup?.version !== 1 || backup.game !== id;
      if (resume.disabled) title.textContent = 'Kayıt okunamadı';
      dialog.append(title, resume, fresh);
      document.body.append(dialog);
      dialog.addEventListener('cancel', e => e.preventDefault());
      fresh.onclick = () => { dialog.remove(); begin(); };
      resume.onclick = () => {
        try { restore(backup.state); ready = true; dialog.remove(); save(); }
        catch { title.textContent = 'Kayıt geri yüklenemedi'; resume.disabled = true; }
      };
      // Existing board shortcuts listen on window even when a native dialog has focus.
      function guardShortcuts(event) {
        if (!dialog.isConnected) { window.removeEventListener('keydown', guardShortcuts, true); return; }
        event.stopImmediatePropagation();
      }
      window.addEventListener('keydown', guardShortcuts, true);
      dialog.showModal();
    }
    return save;
  }
  function movePicker(group, choices, play) {
    const select = group.querySelector('select');
    const button = group.querySelector('button');
    function refresh() {
      if (!group.open) return;
      const previous = select.value;
      select.replaceChildren();
      for (const item of choices()) select.add(new Option(item.label, item.value));
      if (Array.from(select.options).some(option => option.value === previous)) select.value = previous;
      button.disabled = !select.options.length;
    }
    group.addEventListener('toggle', refresh);
    group.addEventListener('keydown', event => event.stopPropagation());
    button.onclick = () => {
      const item = choices().find(choice => String(choice.value) === select.value);
      if (item) play(item.move);
      refresh();
    };
    return refresh;
  }
  function newMatchId() {
    const bytes = new Uint32Array(4);
    crypto.getRandomValues(bytes);
    return Array.from(bytes, n => n.toString(16).padStart(8, '0')).join('');
  }
  function careerLock(write) {
    return navigator.locks ? navigator.locks.request('gm_career_v2', write) : Promise.resolve().then(write);
  }
  function updateCareer(id, resultId, change, notice) {
    return careerLock(() => {
      const key = 'gm_career_v2';
      const root = JSON.parse(localStorage.getItem(key) || '{}');
      const record = root[id] || {elo:1500, matches:0, wins:0, badges:[], puzzlesSolved:[]};
      const results = record.recordedResults || [];
      if (resultId && results.includes(resultId)) return;
      change(record);
      if (resultId) record.recordedResults = results.concat(resultId);
      root[id] = record;
      localStorage.setItem(key, JSON.stringify(root));
      if (window.parent !== window) window.parent.postMessage({type:'gm_telemetry', game:id, career:record}, '*');
    }).catch(() => notice('Kariyer kaydedilemedi. Depolama alanını kontrol edin.'));
  }
  function saveCareerChange(id, before, after, resultId, notice) {
    const completed = after.matches > before.matches;
    const solved = after.puzzlesSolved.filter(item => !before.puzzlesSolved.includes(item));
    return updateCareer(id, completed ? resultId : null, record => {
      const duplicateLesson = solved.length && solved.every(item => record.puzzlesSolved.includes(item));
      if (!duplicateLesson) record.elo += after.elo - before.elo;
      for (const key of ['matches','wins','marsWins']) {
        if (key in after) record[key] = (record[key] || 0) + after[key] - (before[key] || 0);
      }
      for (const key of ['bestAcc','highRun3C']) if (key in after) record[key] = Math.max(record[key] || 0, after[key]);
      if ('bestPr' in after) record.bestPr = Math.min(record.bestPr ?? 99, after.bestPr);
      record.puzzlesSolved = Array.from(new Set(record.puzzlesSolved.concat(solved)));
      record.badges = Array.from(new Set(record.badges.concat(after.badges)));
    }, notice);
  }
  return {eco, haptics, connectAudioOutput, session, movePicker, newMatchId, careerLock, updateCareer, saveCareerChange};
})();
