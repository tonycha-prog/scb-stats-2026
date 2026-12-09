/* Volleydex : trophées calculés à partir des stats de la base (aucune donnée en dur).
   Catalogue : volleydex/trophees.json · Icônes : volleydex/icones.json (game-icons.net, CC BY 3.0)
   Le calcul suit les mêmes règles que le calibrage Python (voir trophees.json > notes). */
(function () {
  'use strict';
  const ROOT_ID = 'vdx-root';
  const NIV_ORD = ['bronze', 'argent', 'or', 'legende'];
  const NIV_LAB = { bronze: 'BRONZE', argent: 'ARGENT', or: 'OR', legende: 'LÉGENDE' };
  const NIV_HEX = { bronze: '#D08A4E', argent: '#C8D3E0', or: '#FFD447', legende: '#B46CFF' };
  const RANGS = [[0, 'Recrue'], [10, 'Espoir'], [20, 'Titulaire'], [35, 'Cadre'], [50, 'Capitaine'], [60, 'Légende du club']];
  let CAT = null, ICO = null, CAL = null, loadErr = false;
  const ui = { joueur: null, closed: {}, sel: null, lastFocus: null, view: 'profil', celebrated: {}, anim: null, niv: null };
  try { ui.joueur = localStorage.getItem('vdx-joueur'); } catch (e) { /* stockage indisponible */ }

  Promise.all([
    fetch('volleydex/trophees.json', { cache: 'no-store' }).then((r) => r.json()),
    fetch('volleydex/icones.json').then((r) => r.json()),
    fetch('calendrier/ffvb.json', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : {})).catch(() => ({}))
  ]).then(([c, i, f]) => { CAT = c; ICO = i; CAL = f; render(); window.dispatchEvent(new Event('vdx-ready')); })
    .catch((e) => { console.warn('Volleydex', e); loadErr = true; render(); });

  /* ---------- indicateurs (mêmes définitions que le calibrage) ---------- */
  function metrics(c) {
    const g = (k) => +c[k] || 0;
    const m = {
      aces: g('serv_aces'), serv_nb: g('serv_nb'), serv_fautes: g('serv_fautes'), serv_diff: g('serv_adv_diff'),
      att_nb: g('att_nb'), att_pts: g('att_points'), att_fautes: g('att_fautes'), att_bloquees: g('att_bloquees'),
      pts_bloc: g('point_bloc'), bloc_touche: g('bloc_touche'), rec_plus: g('rec_plus_passeur'),
      rec_nb: g('rec_plus_passeur') + g('rec_moy_tmoy') + g('rec_moins_manquee'), rec_manq: g('rec_moins_manquee'),
      def_ok: g('def_ok_passeur'), def_nb: g('def_ok_passeur') + g('def_tmoy') + g('def_moins_manquee'),
      rel_plus: g('rel_plus_passeur'), rel_nb: g('rel_plus_passeur') + g('rel_moy'), autres_fautes: g('autres_fautes')
    };
    m.blocs = m.pts_bloc + m.bloc_touche;
    m.points = m.aces + m.att_pts + m.pts_bloc;
    m.fautes = m.serv_fautes + m.att_fautes + m.autres_fautes;
    m.positifs = m.aces + m.serv_diff + m.att_pts + g('att_adv_diff') + m.blocs + m.rec_plus + m.def_ok + m.rel_plus;
    m.coeff = m.fautes ? m.points / m.fautes : (m.points ? 99 : 0);
    m.rec_plus_pct = m.rec_nb ? m.rec_plus / m.rec_nb : 0;
    m.def_ok_pct = m.def_nb ? m.def_ok / m.def_nb : 0;
    m.ballons = m.serv_nb + m.att_nb + m.rec_nb + m.def_nb + m.rel_nb + m.blocs;
    return m;
  }
  const SUM_KEYS = ['serv_nb', 'serv_aces', 'serv_adv_diff', 'serv_fautes', 'serv_neutres', 'att_nb', 'att_points', 'att_adv_diff', 'att_fautes',
    'att_bloquees', 'point_bloc', 'rec_plus_passeur', 'rec_moy_tmoy', 'rec_moins_manquee', 'def_ok_passeur', 'def_tmoy', 'def_moins_manquee',
    'rel_plus_passeur', 'rel_moy', 'autres_fautes', 'bloc_touche'];
  function add(acc, r) { SUM_KEYS.forEach((k) => { acc[k] = (acc[k] || 0) + (+r[k] || 0); }); return acc; }

  /* ---------- rang de l'adversaire au moment du match (calendrier FFVB) ---------- */
  function rangs(adv, date) {
    const cl = (CAL && CAL.classement) || [];
    const off = (CAL && CAL.alias_base && CAL.alias_base[adv]) || adv;
    const cur = Object.fromEntries(cl.map((e) => [e.equipe, e.rang]));
    let ra = null, nr = null;
    const ms = ((CAL && CAL.matchs) || []).filter((m) => m.adversaire === off && m.date);
    if (ms.length) {
      const t = new Date(date).getTime();
      const best = ms.reduce((a, b) => (Math.abs(new Date(a.date) - t) <= Math.abs(new Date(b.date) - t) ? a : b));
      if (best.rang_adv != null) { ra = best.rang_adv; nr = best.notre_rang; }
    }
    if (ra == null) { ra = cur[off] != null ? cur[off] : null; nr = CAL && CAL.nous ? cur[CAL.nous] : null; }
    return { rang_adv: ra == null ? 99 : ra, mieux: ra != null && nr != null && ra < nr ? 1 : 0 };
  }

  /* ---------- la saison, match par match ---------- */
  function buildSeason(rows) {
    const byM = new Map();
    rows.forEach((r) => { if (!byM.has(r.match_id)) byM.set(r.match_id, []); byM.get(r.match_id).push(r); });
    return [...byM.keys()].sort((a, b) => a - b).map((mid) => {
      const rs = byM.get(mid), r0 = rs[0];
      const setMap = new Map();
      rs.forEach((r) => { if (r.score_equipe != null) setMap.set(r.set_no, r); });
      const ss = [...setMap.values()].sort((a, b) => a.set_no - b.set_no);
      let nous = 0, eux = 0, mene = 0, ecr = 0, prol = 0;
      ss.forEach((s) => {
        const won = s.score_equipe > s.score_adv;
        if (won) {
          if (s.score_equipe - s.score_adv >= 10) ecr++;
          if (s.score_equipe > (s.set_no === 5 ? 15 : 25)) prol++;
          nous++;
        } else eux++;
        if (eux > nous) mene = 1;
      });
      const rk = rangs(r0.adversaire, r0.date);
      const tot = {}, J = {};
      rs.forEach((r) => {
        add(tot, r);
        if (!J[r.joueur]) J[r.joueur] = { acc: {}, sets: [] };
        add(J[r.joueur].acc, r);
        J[r.joueur].sets.push(metrics(r));
      });
      const eq = metrics(tot);
      const last = ss[ss.length - 1];
      Object.assign(eq, {
        victoire: nous > eux ? 1 : 0, sets_nous: nous, sets_eux: eux, mene_aux_sets: mene,
        exterieur: /ext/i.test(r0.lieu || '') ? 1 : 0,
        tie_break_gagne: ss.length === 5 && last.score_equipe > last.score_adv ? 1 : 0,
        set_ecrasant: ecr, set_prolonge_gagne: prol, mieux_classe: rk.mieux, rang_adv: rk.rang_adv,
        sets_gagnes_mieux_classe: nous * rk.mieux
      });
      const P = {};
      Object.entries(J).forEach(([j, o]) => {
        const x = metrics(o.acc);
        x.sets = o.sets.length;
        x.points_moins_fautes = x.points - x.fautes;
        Object.entries(eq).forEach(([k, v]) => { x['eq.' + k] = v; });
        P[j] = { m: x, sets: o.sets };
      });
      return { id: mid, date: r0.date, adv: r0.adversaire, J: P };
    });
  }

  const OPS = { '==': (a, b) => a === b, '>=': (a, b) => a >= b, '<=': (a, b) => a <= b, '>': (a, b) => a > b };
  const ok = (x, cond) => (cond || []).every(([k, op, v]) => OPS[op](x[k], v));

  function evaluate(season, joueur) {
    const played = season.map((M, i) => [i, M.J[joueur]]).filter(([, p]) => p);
    const res = {}, prog = {};
    CAT.trophees.forEach((t) => {
      const R = t.regle, ty = R.type;
      if (ty.startsWith('meta')) return;
      const seq = played.filter(([i]) => season[i].id >= (R.depuis_match || 0));
      let done = null, cur = 0;
      if (ty === 'compte_matchs') {
        seq.forEach(([i, p]) => { if (ok(p.m, R.cond)) cur++; if (cur >= R.n && done == null) done = i; });
        prog[t.id] = [Math.min(cur, R.n), R.n];
      } else if (ty === 'compte_sets') {
        seq.forEach(([i, p]) => { cur += p.sets.filter((s) => ok(s, R.cond)).length; if (cur >= R.n && done == null) done = i; });
        prog[t.id] = [Math.min(cur, R.n), R.n];
      } else if (ty === 'cumul') {
        seq.forEach(([i, p]) => { cur += p.m[R.metrique]; if (cur >= R.seuil && done == null) done = i; });
        prog[t.id] = [Math.min(cur, R.seuil), R.seuil];
      } else if (ty === 'serie') {
        seq.forEach(([i, p]) => { cur = ok(p.m, R.cond) ? cur + 1 : 0; if (cur >= R.n && done == null) done = i; });
        prog[t.id] = [Math.min(cur, R.n), R.n];
      } else if (ty === 'record_perso') {
        const hist = [];
        seq.forEach(([i, p]) => {
          const v = p.m[R.metrique];
          if (hist.length >= R.apres_matchs && v > Math.max(...hist) && done == null) done = i;
          hist.push(v);
        });
        prog[t.id] = [hist.length ? Math.max(...hist) : 0, null];
      } else if (ty === 'hausse') {
        let prev = null; cur = 1;
        seq.forEach(([i, p]) => {
          const v = p.m[R.metrique];
          cur = prev != null && v > prev ? cur + 1 : 1; prev = v;
          if (cur >= R.n && done == null) done = i;
        });
        prog[t.id] = [Math.min(cur, R.n), R.n];
      }
      if (done != null) res[t.id] = done;
    });
    const fams = CAT.familles.map((f) => f.id).filter((f) => f !== 'secrets');
    CAT.trophees.forEach((t) => {
      const R = t.regle;
      if (R.type === 'meta_nb') {
        const order = Object.values(res).sort((a, b) => a - b);
        if (order.length >= R.n) res[t.id] = order[R.n - 1];
        prog[t.id] = [Math.min(order.length, R.n), R.n];
      } else if (R.type === 'meta_familles') {
        const min = NIV_ORD.indexOf(R.niveau_min || 'bronze'), fam = {};
        CAT.trophees.forEach((tt) => {
          if (tt.id in res && fams.includes(tt.famille) && NIV_ORD.indexOf(tt.niveau) >= min) {
            fam[tt.famille] = Math.min(fam[tt.famille] == null ? 1e9 : fam[tt.famille], res[tt.id]);
          }
        });
        if (Object.keys(fam).length === fams.length) res[t.id] = Math.max(...Object.values(fam));
        prog[t.id] = [Object.keys(fam).length, fams.length];
      }
    });
    return { res, prog };
  }

  /* ---------- rendu ---------- */
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const dm = (d) => { const x = new Date(d); return isNaN(x) ? '' : String(x.getUTCDate()).padStart(2, '0') + '/' + String(x.getUTCMonth() + 1).padStart(2, '0'); };
  const svg = (id, fill) => '<svg viewBox="0 0 512 512" aria-hidden="true" focusable="false"><path fill="' + fill + '" d="' + ICO.icones[id] + '"></path></svg>';
  const col = (niv) => 'var(--' + niv + ')';
  // les trophées secrets gardent leur propre couleur, pour bien ressortir dans l'armoire
  const qcol = (q) => (q.t.secret ? 'var(--pink)' : col(q.t.niveau));

  function quests(season, joueur) {
    const { res, prog } = evaluate(season, joueur);
    return CAT.trophees.map((t) => {
      const i = res[t.id], done = i != null, hid = !!t.secret && !done;
      const [c, m] = prog[t.id] || [0, null];
      return {
        t, done, hid, c, m, pct: m ? Math.min(100, Math.round(100 * c / m)) : 0,
        nom: hid ? '???' : t.nom,
        acc: hid ? 'Trophée secret : continue à jouer pour le découvrir.' : t.accomplissement,
        quand: done ? { date: season[i].date, adv: season[i].adv } : null,
        icon: hid ? '_secret' : t.id
      };
    });
  }

  const isAnim = (q) => !!(ui.anim && ui.anim.has(q.t.id));

  function rowHTML(q, active) {
    const locked = !q.done && !active;
    const ring = q.done ? qcol(q) : active ? 'var(--cyan)' : 'var(--line)';
    const tile = q.done ? qcol(q) : 'var(--bg)';
    const fill = q.done ? '#12101F' : active ? '#3DE0E8' : '#5A5385';
    const stat = q.done ? '✓ ' + dm(q.quand.date) : q.hid ? '' : q.m ? q.c + '/' + q.m : 'record ' + q.c;
    const statCol = q.done ? qcol(q) : active ? 'var(--cyan)' : 'var(--dim)';
    const bar = !q.done && !q.hid && q.m ? '<div class="vdx-bar"><i style="width:' + q.pct + '%"></i></div>' : '';
    return '<button type="button" class="vdx-row' + (locked ? ' is-locked' : '') + (active ? ' is-active' : '') + (isAnim(q) ? ' is-flash' : '') + '" data-q="' + q.t.id + '">' +
      '<span class="vdx-ic' + (locked ? ' is-blur' : '') + '" style="background:' + tile + ';box-shadow:inset 0 0 0 2px ' + ring + '">' + svg(q.icon, fill) + '</span>' +
      '<span class="vdx-body"><span class="vdx-l1"><b>' + esc(q.nom) +
      // difficulté d'une quête pas encore obtenue : étiquette texte (les obtenues ont déjà leur tuile colorée)
      (!q.done && !q.hid ? ' <span class="vdx-niv" style="color:' + col(q.t.niveau) + '">' + NIV_LAB[q.t.niveau] + '</span>' : '') + '</b><span class="vdx-stat" style="color:' + statCol + '">' + esc(stat) + '</span></span>' +
      '<span class="vdx-acc" style="display:block">' + esc(q.acc) + '</span>' + bar + '</span></button>';
  }

  function render() {
    const root = document.getElementById(ROOT_ID);
    if (!root) return;
    if (loadErr) { root.innerHTML = '<div class="vdx"><p class="vdx-empty">Le Volleydex n’a pas pu être chargé. Recharge la page.</p></div>'; return; }
    const d = typeof dash !== 'undefined' && dash.data('stats');
    if (!CAT || !ICO || !d || d.status !== 'ok') { root.innerHTML = '<div class="vdx"><p class="vdx-empty">Chargement du Volleydex…</p></div>'; return; }
    const rows = d.data;
    const season = buildSeason(rows);
    const joueurs = [...new Set(rows.map((r) => r.joueur))].sort((a, b) => a.localeCompare(b, 'fr'));
    if (!joueurs.includes(ui.joueur)) ui.joueur = joueurs[0];
    drawTicker(season);
    const J = ui.joueur;
    const Q = quests(season, J);
    celebrate(root, season, J, Q);
    ui.Q = Q; ui.season = season;
    const nOk = Q.filter((q) => q.done).length, total = Q.length;
    const tiers = NIV_ORD.map((n) => Q.filter((q) => q.done && q.t.niveau === n).length);
    const nbM = season.filter((M) => M.J[J]).length;
    let rang = RANGS[0][1], next = null;
    RANGS.forEach(([s, nm], k) => { if (nOk >= s) { rang = nm; next = RANGS[k + 1] || null; } });
    const on = Math.round(20 * nOk / total);
    const enCours = Q.filter((q) => !q.done && !q.hid && q.m && q.c > 0)
      .sort((a, b) => b.pct - a.pct || NIV_ORD.indexOf(a.t.niveau) - NIV_ORD.indexOf(b.t.niveau)).slice(0, 5);

    let h = '<div class="vdx">';
    h += '<div class="vdx-top"><div class="vdx-logo">VOLLEYDEX</div><label class="vdx-pick">Joueur <select id="vdx-sel">' +
      joueurs.map((j) => '<option' + (j === J ? ' selected' : '') + '>' + esc(j) + '</option>').join('') + '</select></label></div>';
    h += '<div class="vdx-views" role="tablist" aria-label="Vue du Volleydex">' +
      [['profil', 'MON VOLLEYDEX'], ['classement', 'CLASSEMENT']].map(([v, l]) => '<button type="button" role="tab" class="vdx-view" data-v="' + v + '" aria-selected="' + (ui.view === v) + '">' + l + '</button>').join('') + '</div>';
    if (ui.view === 'classement') {
      h += rankingHTML(season, joueurs, J, total) + '</div>';
      root.innerHTML = h;
      bindCommon(root);
      root.querySelectorAll('.vdx-rk').forEach((b) => b.addEventListener('click', () => {
        ui.joueur = b.dataset.j; ui.view = 'profil';
        try { localStorage.setItem('vdx-joueur', ui.joueur); } catch (er) { /* rien */ }
        render(); const r = document.getElementById(ROOT_ID); if (r) r.scrollIntoView({ block: 'start' });
      }));
      return;
    }
    h += cabinetHTML(Q, season, J);
    h += '<div class="vdx-layout"><div class="vdx-side">';
    h += '<div class="vdx-id"><div class="vdx-av" aria-hidden="true">' + esc(J.charAt(0).toUpperCase()) + '</div><div><div class="vdx-name">' + esc(J.toUpperCase()) + '</div>' +
      '<div class="vdx-rank">Rang <b>' + rang + '</b>' + (next ? ' · prochain rang à ' + next[0] : '') + ' · ' + nbM + ' match' + (nbM > 1 ? 's' : '') + '</div></div></div>';
    h += '<div class="vdx-xp"><div class="vdx-xp-h"><span>TROPHÉES</span><span>' + (ui.anim ? '<span class="vdx-pop">' + nOk + '</span>' : nOk) + ' / ' + total + '</span></div><div class="vdx-blocks" aria-hidden="true">' +
      Array.from({ length: 20 }, (_, k) => '<i' + (k < on ? ' class="on"' : '') + '></i>').join('') + '</div>' +
      '<div class="vdx-tiers">' + NIV_ORD.map((n, k) => '<div><b class="' + (ui.anim && Q.some((q) => isAnim(q) && q.t.niveau === n) ? 'vdx-pop' : '') + '" style="color:' + col(n) + '">' + tiers[k] + '</b>' + (n === 'legende' ? 'légende' : n) + '</div>').join('') + '</div></div>';
    h += '<h2 class="vdx-h2">▶ QUÊTES EN COURS</h2><div class="vdx-list">' +
      (enCours.length ? enCours.map((q) => rowHTML(q, true)).join('') : '<p class="vdx-empty">Toutes les quêtes commencées sont terminées. Bravo !</p>') + '</div>';
    h += '</div><div class="vdx-main"><h2 class="vdx-h2" style="margin-top:0">▶ TOUTES LES QUÊTES</h2>';
    // filtre par difficulté (les secrets pas encore trouvés restent cachés, même filtrés)
    h += '<div class="vdx-filt" role="group" aria-label="Filtrer les quêtes par difficulté">' +
      [[null, 'TOUTES']].concat(NIV_ORD.map((n) => [n, NIV_LAB[n]])).map(([n, l]) => {
        const qn = n ? Q.filter((q) => q.t.niveau === n && !q.hid) : Q;
        return '<button type="button" class="vdx-fb" data-n="' + (n || '') + '" aria-pressed="' + (ui.niv === n) + '">' +
          (n ? '<i style="background:' + col(n) + '"></i>' : '') + l + ' <span>' + qn.filter((q) => q.done).length + '/' + qn.length + '</span></button>';
      }).join('') + '</div>';
    let shown = 0;
    CAT.familles.forEach((f) => {
      const qs = Q.filter((q) => q.t.famille === f.id && (!ui.niv || (q.t.niveau === ui.niv && !q.hid)));
      if (ui.niv && !qs.length) return;
      shown += qs.length;
      const open = ui.niv ? true : !ui.closed[f.id];
      h += '<div class="vdx-world"><button type="button" class="vdx-wbtn" data-w="' + f.id + '" aria-expanded="' + open + '"><span class="ch">' + (open ? '▼' : '▶') + '</span>' +
        '<span class="nm">' + esc(f.nom.toUpperCase()) + '</span><span class="ct">' + qs.filter((q) => q.done).length + '/' + qs.length + '</span></button>' +
        (open ? '<div class="vdx-wlist">' + qs.map((q) => rowHTML(q, false)).join('') + '</div>' : '') + '</div>';
    });
    if (ui.niv && !shown) h += '<p class="vdx-empty">Aucune quête visible à ce niveau.</p>';
    h += '<p class="vdx-credit">Les trophées se débloquent à partir des stats saisies après chaque match. Icônes : <a href="https://game-icons.net" target="_blank" rel="noopener">game-icons.net</a>, licence CC BY 3.0.</p>';
    h += '</div></div></div>';
    root.innerHTML = h;

    bindCommon(root);
    root.querySelectorAll('.vdx-fb').forEach((b) => b.addEventListener('click', () => {
      const n = b.dataset.n || null;
      ui.niv = ui.niv === n ? null : n; render();
      const nb = document.querySelector('.vdx-fb[data-n="' + (ui.niv || '') + '"]'); if (nb) nb.focus();
    }));
    root.querySelectorAll('.vdx-wbtn').forEach((b) => b.addEventListener('click', () => {
      if (ui.niv) return;
      ui.closed[b.dataset.w] = !ui.closed[b.dataset.w]; render();
      const nb = document.querySelector('.vdx-wbtn[data-w="' + b.dataset.w + '"]'); if (nb) nb.focus();
    }));
    root.querySelectorAll('.vdx-row, .vdx-cab-t').forEach((b) => b.addEventListener('click', () => openSheet(b.dataset.q, b)));
  }

  /* ---------- armoire : les trophées débloqués, du plus rare au plus courant ---------- */
  function cabinetHTML(Q, season, J) {
    const done = Q.filter((q) => q.done);
    const lastIdx = season.reduce((a, M, i) => (M.J[J] ? i : a), -1);
    const lastDate = lastIdx >= 0 ? season[lastIdx].date : null;
    done.sort((a, b) => !!b.t.secret - !!a.t.secret || NIV_ORD.indexOf(b.t.niveau) - NIV_ORD.indexOf(a.t.niveau) || new Date(a.quand.date) - new Date(b.quand.date));
    const nNew = done.filter((q) => q.quand.date === lastDate).length;
    const left = Q.length - done.length;
    let h = '<div class="vdx-cab"><div class="vdx-cab-h"><span>ARMOIRE À TROPHÉES</span><span>' + done.length + '</span></div>';
    h += '<div class="vdx-cab-grid" role="group" aria-label="' + done.length + ' trophées débloqués sur ' + Q.length + '">';
    let nd = 0;
    done.forEach((q) => {
      const isNew = q.quand.date === lastDate, drop = isAnim(q);
      h += '<button type="button" class="vdx-cab-t' + (isNew ? ' is-new' : '') + (drop ? ' is-drop' : '') + (q.t.secret ? ' is-secret' : '') + '" style="background:' + qcol(q) + (drop ? ';animation-delay:' + (0.2 + 0.25 * nd++).toFixed(2) + 's,' + (0.8 + 0.25 * nd).toFixed(2) + 's' : '') + '" data-q="' + q.t.id + '" title="' + esc(q.nom) + (q.t.secret ? ' (secret)' : '') + '" aria-label="' + esc(q.nom) + (q.t.secret ? ', trophée secret' : '') + '">' + svg(q.icon, '#12101F') + '</button>';
    });
    if (left) h += '<span class="vdx-cab-left">+' + left + '</span>';
    h += '</div>';
    if (nNew) h += '<div class="vdx-cab-new">✦ ' + nNew + ' nouveau' + (nNew > 1 ? 'x' : '') + ' au dernier match</div>';
    return h + '</div>';
  }

  function bindCommon(root) {
    root.querySelector('#vdx-sel').addEventListener('change', (e) => {
      ui.joueur = e.target.value;
      try { localStorage.setItem('vdx-joueur', ui.joueur); } catch (er) { /* rien */ }
      render();
    });
    root.querySelectorAll('.vdx-view').forEach((b) => b.addEventListener('click', () => {
      ui.view = b.dataset.v; render();
      const nb = document.querySelector('.vdx-view[data-v="' + ui.view + '"]'); if (nb) nb.focus();
    }));
  }

  /* ---------- classement en nombre de trophées ---------- */
  function rankingHTML(season, joueurs, J, total) {
    const L = joueurs.map((j) => {
      const Q = quests(season, j), done = Q.filter((q) => q.done);
      const last = done.reduce((a, q) => (!a || new Date(q.quand.date) > new Date(a.quand.date) ? q : a), null);
      return { j, n: done.length, tiers: NIV_ORD.map((n) => done.filter((q) => q.t.niveau === n).length),
        lastDate: last ? last.quand.date : '', matchs: season.filter((M) => M.J[j]).length };
    }).sort((a, b) => b.n - a.n || b.tiers[3] - a.tiers[3] || b.tiers[2] - a.tiers[2] || b.tiers[1] - a.tiers[1] || a.j.localeCompare(b.j, 'fr'));
    let rank = 0, prev = null;
    L.forEach((x, k) => { if (x.n !== prev) { rank = k + 1; prev = x.n; } x.rank = rank; });
    const team = L.reduce((a, x) => a + x.n, 0);
    const medal = { 1: 'var(--or)', 2: 'var(--argent)', 3: 'var(--bronze)' };
    let h = '<div class="vdx-rank-wrap"><h2 class="vdx-h2" style="margin-top:20px">▶ CLASSEMENT DES TROPHÉES</h2>' +
      '<p class="vdx-rk-note">Ensemble, l’équipe a déjà débloqué <b>' + team + '</b> trophées. Touche un joueur pour ouvrir son Volleydex.</p><ol class="vdx-rk-list">';
    L.forEach((x) => {
      const me = x.j === J;
      h += '<li><button type="button" class="vdx-rk' + (me ? ' is-me' : '') + '" data-j="' + esc(x.j) + '">' +
        '<span class="vdx-rk-pos" style="color:' + (medal[x.rank] || 'var(--mut)') + '">' + x.rank + '</span>' +
        '<span class="vdx-rk-av" aria-hidden="true">' + esc(x.j.charAt(0).toUpperCase()) + '</span>' +
        '<span class="vdx-rk-body"><span class="vdx-rk-l1"><b>' + esc(x.j) + '</b><span class="vdx-rk-n">' + x.n + '<small> / ' + total + '</small></span></span>' +
        '<span class="vdx-bar"><i style="width:' + Math.round(100 * x.n / total) + '%"></i></span>' +
        '<span class="vdx-rk-tiers">' + NIV_ORD.map((n, k) => '<span><i style="background:' + col(n) + '"></i>' + x.tiers[k] + '</span>').join('') +
        '<span class="vdx-rk-m">' + x.matchs + ' match' + (x.matchs > 1 ? 's' : '') + '</span></span></span></button></li>';
    });
    return h + '</ol><p class="vdx-credit">À égalité de trophées, le classement départage par le nombre de trophées légende, puis or, puis argent.</p></div>';
  }

  /* ---------- fiche d'une quête ---------- */
  function openSheet(id, from) {
    closeSheet(false);
    const q = ui.Q.find((x) => x.t.id === id);
    if (!q) return;
    ui.lastFocus = from || null;
    const fam = CAT.familles.find((f) => f.id === q.t.famille).nom;
    const F = CAT.entrainements[q.t.entrainement] || { conseil: '', exercices: [] };
    const tile = q.done ? qcol(q) : 'var(--bg)';
    const ring = q.done ? qcol(q) : 'var(--cyan)';
    let h = '<div class="vdx vdx-modal" role="dialog" aria-modal="true" aria-labelledby="vdx-st" style="padding:0;border-radius:0;background:transparent">' +
      '<button type="button" class="vdx-shade" aria-label="Fermer la fiche" data-close></button>' +
      '<div class="vdx-sheet" style="box-shadow:0 0 0 4px ' + ring + '">' +
      '<button type="button" class="vdx-x" aria-label="Fermer" data-close>✕</button>' +
      '<div class="vdx-shead"><div class="vdx-big" style="background:' + tile + ';box-shadow:inset 0 0 0 3px ' + ring + '">' + svg(q.icon, q.done ? '#12101F' : '#3DE0E8') + '</div>' +
      '<div><div class="vdx-tag" style="color:' + col(q.t.niveau) + '">' + (q.done ? 'DÉBLOQUÉ' : 'QUÊTE') + ' · ' + NIV_LAB[q.t.niveau] + ' · ' + esc(fam.toUpperCase()) + '</div>' +
      '<h3 class="vdx-stitle" id="vdx-st">' + esc(q.nom.toUpperCase()) + '</h3></div></div>' +
      '<p class="vdx-sacc">' + esc(q.acc) + '</p>';
    if (q.done) h += '<div class="vdx-done" style="color:' + col(q.t.niveau) + '"><b>✓ Débloqué le ' + dm(q.quand.date) + '</b> contre ' + esc(q.quand.adv) + '</div>';
    else if (!q.hid && q.m) {
      const reste = q.m - q.c;
      h += '<div class="vdx-sbar"><i style="width:' + q.pct + '%"></i></div><div class="vdx-snum"><span>' + q.c + ' / ' + q.m + '</span><b>' + (reste > 0 ? 'Encore ' + reste + ' !' : '') + '</b></div>';
    } else if (!q.hid && q.m == null) h += '<div class="vdx-snum"><span>Ton record actuel : ' + q.c + '</span></div>';
    h += '<div class="vdx-miss"><h4>MISSIONS D’ENTRAÎNEMENT</h4><p>' + esc(F.conseil) + '</p>' +
      F.exercices.map((e) => '<div class="vdx-ex"><b>★ ' + esc(e.nom) + '</b> — ' + esc(e.detail) + '</div>').join('') + '</div>' +
      '<button type="button" class="vdx-back" data-close>RETOUR AUX QUÊTES</button></div></div>';
    const wrap = document.createElement('div');
    wrap.id = 'vdx-sheet';
    wrap.innerHTML = h;
    document.body.appendChild(wrap);
    wrap.querySelectorAll('[data-close]').forEach((b) => b.addEventListener('click', () => closeSheet(true)));
    document.addEventListener('keydown', onKey);
    wrap.querySelector('.vdx-x').focus();
  }
  function onKey(e) { if (e.key === 'Escape') closeSheet(true); }
  function closeSheet(restore) {
    const w = document.getElementById('vdx-sheet');
    if (!w) return;
    w.remove();
    document.removeEventListener('keydown', onKey);
    if (restore && ui.lastFocus) {
      const sel = document.querySelector('.' + ui.lastFocus.classList[0] + '[data-q="' + ui.lastFocus.dataset.q + '"]');
      (sel || ui.lastFocus).focus();
    }
  }

  /* ---------- nouvelles quêtes : écran de déblocage (une seule fois par appareil) ---------- */
  function seenGet() { try { return JSON.parse(localStorage.getItem('vdx-vus')) || {}; } catch (e) { return {}; } }
  function seenSet(o) { try { localStorage.setItem('vdx-vus', JSON.stringify(o)); } catch (e) { /* stockage indisponible */ } }
  function celebrate(root, season, J, Q) {
    if (ui.view !== 'profil' || ui.celebrated[J] || root.closest('[hidden]') || document.getElementById('vdx-unl')) return;
    ui.celebrated[J] = true;
    const lastIdx = season.reduce((a, M, i) => (M.J[J] ? i : a), -1);
    const lastDate = lastIdx >= 0 ? season[lastIdx].date : null;
    const S = seenGet();
    // première visite sur cet appareil : seules les quêtes du dernier match comptent comme nouvelles
    const seen = new Set(S[J] || Q.filter((q) => q.done && q.quand.date !== lastDate).map((q) => q.t.id));
    const fresh = Q.filter((q) => q.done && !seen.has(q.t.id))
      .sort((a, b) => NIV_ORD.indexOf(b.t.niveau) - NIV_ORD.indexOf(a.t.niveau));
    S[J] = Q.filter((q) => q.done).map((q) => q.t.id);
    seenSet(S);
    if (fresh.length) setTimeout(() => openUnlock(fresh, J), 0);
  }
  function openUnlock(list, J) {
    let k = 0;
    const wrap = document.createElement('div');
    wrap.id = 'vdx-unl';
    document.body.appendChild(wrap);
    const finish = () => {
      wrap.remove();
      document.removeEventListener('keydown', onEsc);
      ui.anim = new Set(list.map((q) => q.t.id));
      render();
      ui.anim = null;
      const r = document.getElementById(ROOT_ID); if (r) r.scrollIntoView({ block: 'start' });
    };
    const onEsc = (e) => { if (e.key === 'Escape') finish(); };
    document.addEventListener('keydown', onEsc);
    const step = () => {
      const q = list[k], c = q.t.secret ? '#FF4FA3' : NIV_HEX[q.t.niveau], last = k === list.length - 1;
      const fam = (CAT.familles.find((f) => f.id === q.t.famille) || { nom: '' }).nom;
      const rays = [0, 45, 90, 135, 180, 225, 270, 315].map((a) => '<path d="M120 120 112 0h16Z" transform="rotate(' + a + ' 120 120)"></path>').join('');
      const conf = Array.from({ length: 26 }, (_, i) => '<i class="vdx-unl-c" style="left:' + ((i * 37) % 100) + '%;width:' + (i % 3 ? 6 : 10) + 'px;height:' + (i % 3 ? 6 : 10) + 'px;background:' +
        ['#FFD447', '#3DE0E8', '#FF4FA3', '#B46CFF', '#EDEBFA'][i % 5] + ';animation-delay:' + (0.9 + ((i * 7) % 10) / 12).toFixed(2) + 's"></i>').join('');
      wrap.innerHTML = '<div class="vdx vdx-unl" role="dialog" aria-modal="true" aria-labelledby="vdx-ut" aria-describedby="vdx-ud">' +
        '<div class="vdx-unl-in">' +
        '<p class="vdx-unl-k">' + esc(J.toUpperCase()) + (list.length > 1 ? ' · ' + (k + 1) + '/' + list.length : '') + '</p>' +
        '<h2 class="vdx-unl-t" id="vdx-ut">QUÊTE<br>DÉBLOQUÉE !</h2>' +
        '<div class="vdx-unl-stage"><svg class="vdx-unl-rays" viewBox="0 0 240 240" aria-hidden="true" style="fill:' + c + '">' + rays + '</svg>' +
        '<div class="vdx-unl-tile" style="background:' + c + '">' + svg(q.icon, '#12101F') + '</div></div>' +
        '<p class="vdx-unl-tag" style="color:' + c + '">' + NIV_LAB[q.t.niveau] + ' · ' + esc(fam.toUpperCase()) + '</p>' +
        '<h3 class="vdx-unl-n" style="color:' + c + '">' + esc(q.nom.toUpperCase()) + '</h3>' +
        '<p class="vdx-unl-a" id="vdx-ud">' + esc(q.acc) + '</p>' +
        '<div class="vdx-unl-btns"><button type="button" class="vdx-back" data-next>' + (last ? 'CONTINUER' : 'QUÊTE SUIVANTE ▸') + '</button>' +
        (list.length > 1 && !last ? '<button type="button" class="vdx-unl-skip" data-skip>Tout passer</button>' : '') + '</div></div>' +
        conf + '<div class="vdx-unl-flash" aria-hidden="true"></div></div>';
      wrap.querySelector('[data-next]').addEventListener('click', () => { if (last) finish(); else { k++; step(); } });
      const sk = wrap.querySelector('[data-skip]'); if (sk) sk.addEventListener('click', finish);
      wrap.querySelector('[data-next]').focus();
    };
    step();
  }

  /* ---------- quêtes débloquées pendant un match (bandeau du dashboard, comptes rendus) ---------- */
  function unlockedAt(matchId, season) {
    if (!CAT || !ICO) return null;
    if (!season) {
      const d = typeof dash !== 'undefined' && dash.data('stats');
      if (!d || d.status !== 'ok') return null;
      season = buildSeason(d.data);
    }
    const i = season.findIndex((M) => M.id === matchId);
    if (i < 0) return [];
    const out = [];
    Object.keys(season[i].J).sort((a, b) => a.localeCompare(b, 'fr')).forEach((j) => {
      const { res } = evaluate(season, j);
      CAT.trophees.filter((t) => res[t.id] === i)
        .sort((a, b) => NIV_ORD.indexOf(b.niveau) - NIV_ORD.indexOf(a.niveau))
        .forEach((t) => out.push({ joueur: j, id: t.id, nom: t.nom, niveau: t.niveau, couleur: t.secret ? '#FF4FA3' : NIV_HEX[t.niveau], icone: svg(t.id, '#12101F') }));
    });
    return out;
  }
  function drawTicker(season) {
    const b = document.getElementById('vdx-tick');
    if (!b || !season.length) return;
    const L = unlockedAt(season[season.length - 1].id, season) || [];
    if (!L.length) { b.hidden = true; return; }
    const sig = L.map((x) => x.joueur + x.id).join('|');
    if (b.dataset.sig === sig) return;
    b.dataset.sig = sig;
    // une quête à la fois (un défilement continu de toutes les quêtes devenait trop large pour les téléphones)
    const lines = L.map((x) => '<i style="background:' + x.couleur + '"></i><span>' + esc(x.joueur.toUpperCase()) + ' : DÉBLOQUÉ « ' + esc(x.nom) + ' »</span>');
    b.setAttribute('aria-label', 'Quêtes débloquées au dernier match : ' + L.map((x) => x.joueur + ' : débloqué « ' + x.nom + ' »').join(', ') + '. Ouvrir le Volleydex.');
    b.innerHTML = '<span class="vdx-tick-i" aria-hidden="true"></span><span class="vdx-tick-n" aria-hidden="true"></span>';
    const it = b.querySelector('.vdx-tick-i'), n = b.querySelector('.vdx-tick-n');
    let k = 0;
    const show = () => {
      it.innerHTML = lines[k];
      n.textContent = L.length > 1 ? (k + 1) + '/' + L.length : '';
      it.classList.remove('is-in'); void it.offsetWidth; it.classList.add('is-in');
    };
    clearInterval(b._vdxT);
    show();
    if (L.length > 1) b._vdxT = setInterval(() => { if (b.matches(':hover,:focus-visible')) return; k = (k + 1) % L.length; show(); }, 3500);
    b.hidden = false;
  }
  const tk = document.getElementById('vdx-tick');
  if (tk) tk.addEventListener('click', () => { const t = document.querySelector('.lx-tab[data-tab="dex"]'); if (t) { t.click(); t.scrollIntoView({ block: 'start' }); } });

  if (typeof dash !== 'undefined') dash.onData(render);
  document.addEventListener('click', (e) => { const b = e.target.closest && e.target.closest('.lx-tab[data-tab="dex"]'); if (b) render(); });
  window.VOLLEYDEX = { buildSeason, evaluate, metrics, unlockedAt, get catalogue() { return CAT; } };
})();
