// =========================================================
// Fonte — app.js
// Initialisation Supabase + navigation par onglets + export/import JSON
// =========================================================

// ---------------------------------------------------------
// 0. CONFIGURATION — à renseigner avec les identifiants de votre projet Supabase
//    (Project Settings > API dans le dashboard Supabase)
// ---------------------------------------------------------
const SUPABASE_URL = 'https://bwpglzrnpurbsufyrzoz.supabase.co';
const SUPABASE_ANON_KEY = 'sb_publishable_7y1e1M0Dcy7B7k89G2eq1w_gegUKKcM';

// Liste des tables gérées par l'application, dans un ORDRE DE DÉPENDANCE
// (une table ne référence que des tables qui la précèdent dans cette liste).
// Cet ordre est utilisé tel quel pour l'export et inversé pour l'import.
const TABLES = ['exercices', 'exercices_autres', 'cibles_reps', 'fetiches', 'seances', 'series', 'autres_sports'];

const supabaseClient = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

// ---------------------------------------------------------
// 1. Indicateur de connexion
// ---------------------------------------------------------
const syncDot = document.getElementById('sync-dot');
const syncLabel = document.getElementById('sync-label');

function setSyncStatus(state, message) {
  const colors = {
    checking: '#8B96A6',
    ok: '#4FA3C7',
    error: '#E8A33D'
  };
  syncDot.style.backgroundColor = colors[state] || colors.checking;
  syncLabel.textContent = message;
}

async function checkConnection() {
  if (SUPABASE_URL.includes('VOTRE-PROJET') || SUPABASE_ANON_KEY.includes('VOTRE-CLE')) {
    setSyncStatus('error', 'Identifiants Supabase non configurés');
    return;
  }
  setSyncStatus('checking', 'Connexion…');
  try {
    const { error } = await supabaseClient.from('exercices').select('id').limit(1);
    if (error) throw error;
    setSyncStatus('ok', 'Connecté à Supabase');
  } catch (err) {
    console.error('Erreur de connexion Supabase :', err);
    setSyncStatus('error', 'Connexion impossible (voir console)');
  }
}

checkConnection();

// ---------------------------------------------------------
// 2. Navigation par onglets
// ---------------------------------------------------------
const tabButtons = document.querySelectorAll('.tab-btn');
const tabPanels = document.querySelectorAll('.tab-panel');

tabButtons.forEach((btn) => {
  btn.addEventListener('click', () => {
    const target = btn.dataset.tab;

    tabButtons.forEach((b) => {
      b.classList.remove('active');
      b.classList.add('text-fonte-muted');
    });
    btn.classList.add('active');
    btn.classList.remove('text-fonte-muted');

    tabPanels.forEach((panel) => panel.classList.remove('active'));
    document.getElementById(`panel-${target}`).classList.add('active');
  });
});

// --- Sous-onglets à l'intérieur de "Séance active" (Musculation / Autre sport) ---
const seanceSubButtons = document.querySelectorAll('.seance-sub-btn');
const seanceSubPanels = document.querySelectorAll('.seance-sub-panel');

seanceSubButtons.forEach((btn) => {
  btn.addEventListener('click', () => {
    const target = btn.dataset.seanceSub;
    seanceSubButtons.forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    seanceSubPanels.forEach((panel) => panel.classList.add('hidden'));
    document.getElementById(`seance-sub-${target}`).classList.remove('hidden');
    if (target === 'autre') initAutreView();
  });
});
seanceSubButtons[0]?.classList.add('active');

// --- Modale Paramètres (icône engrenage) ---
const settingsModal = document.getElementById('settings-modal');
document.getElementById('btn-open-settings').addEventListener('click', () => {
  settingsModal.classList.remove('hidden');
  loadLibMuscuList();
  loadLibAutreList();
  loadCiblesCache();
});
document.getElementById('btn-close-settings-modal').addEventListener('click', () => settingsModal.classList.add('hidden'));
settingsModal.addEventListener('click', (event) => {
  if (event.target === settingsModal) settingsModal.classList.add('hidden');
});

// ---------------------------------------------------------
// 3. Calendrier
// ---------------------------------------------------------
const JOURS_SEMAINE = ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'];
const MOIS_NOMS = [
  'Janvier', 'Février', 'Mars', 'Avril', 'Mai', 'Juin',
  'Juillet', 'Août', 'Septembre', 'Octobre', 'Novembre', 'Décembre'
];

// État global exposé (utile pour le module "Séance active" à venir : il pourra
// lire window.appState.selectedDate pour savoir sur quel jour créer une séance).
window.appState = {
  viewMode: 'month',       // 'month' | 'week'
  viewDate: new Date(),    // mois ou semaine actuellement affiché
  selectedDate: new Date() // jour sélectionné, "aujourd'hui" par défaut
};

function toDateKey(date) {
  // Format YYYY-MM-DD en heure locale (évite les décalages liés à toISOString/UTC).
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function isSameDay(a, b) {
  return toDateKey(a) === toDateKey(b);
}

function startOfWeek(date) {
  // Semaine démarrant le lundi.
  const d = new Date(date);
  const day = (d.getDay() + 6) % 7; // 0 = lundi ... 6 = dimanche
  d.setDate(d.getDate() - day);
  d.setHours(0, 0, 0, 0);
  return d;
}

const calGrid = document.getElementById('cal-grid');
const calPeriodLabel = document.getElementById('cal-period-label');
const calWeekdayLabels = document.getElementById('cal-weekday-labels');
const calViewButtons = document.querySelectorAll('.cal-view-btn');
const daySummaryTitle = document.getElementById('day-summary-title');
const daySummaryContent = document.getElementById('day-summary-content');

function updateViewToggleUI() {
  calViewButtons.forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.calView === window.appState.viewMode);
  });
}

function getVisibleRange() {
  // Renvoie la plage de dates (début inclus, fin inclus) réellement affichée
  // dans la grille, qu'on soit en vue mois (avec jours de bordure) ou semaine.
  if (window.appState.viewMode === 'week') {
    const start = startOfWeek(window.appState.viewDate);
    const end = new Date(start);
    end.setDate(end.getDate() + 6);
    return { start, end };
  }

  const year = window.appState.viewDate.getFullYear();
  const month = window.appState.viewDate.getMonth();
  const firstOfMonth = new Date(year, month, 1);
  const lastOfMonth = new Date(year, month + 1, 0);
  const start = startOfWeek(firstOfMonth);
  const end = new Date(startOfWeek(lastOfMonth));
  end.setDate(end.getDate() + 6);
  return { start, end };
}

async function fetchIndicatorsForRange(start, end) {
  // Renvoie une Map dateKey -> { muscu: bool, autre: bool }
  const map = new Map();
  try {
    const { data, error } = await supabaseClient
      .from('seances')
      .select('date, type')
      .gte('date', toDateKey(start))
      .lte('date', toDateKey(end));

    if (error) throw error;

    (data || []).forEach((row) => {
      const entry = map.get(row.date) || { muscu: false, autre: false };
      if (row.type === 'muscu') entry.muscu = true;
      if (row.type === 'autre') entry.autre = true;
      map.set(row.date, entry);
    });
  } catch (err) {
    console.error('Erreur chargement indicateurs calendrier :', err);
  }
  return map;
}

async function renderCalendar() {
  updateViewToggleUI();

  const { start, end } = getVisibleRange();
  const indicators = await fetchIndicatorsForRange(start, end);

  // Libellé de la période affichée
  if (window.appState.viewMode === 'week') {
    const endLabel = new Date(end);
    calPeriodLabel.textContent = `${start.getDate()} – ${endLabel.getDate()} ${MOIS_NOMS[endLabel.getMonth()]}`;
    calWeekdayLabels.classList.add('hidden');
  } else {
    calPeriodLabel.textContent = `${MOIS_NOMS[window.appState.viewDate.getMonth()]} ${window.appState.viewDate.getFullYear()}`;
    calWeekdayLabels.classList.remove('hidden');
  }

  calGrid.innerHTML = '';
  calGrid.classList.toggle('week-row', window.appState.viewMode === 'week');

  const currentMonth = window.appState.viewDate.getMonth();
  const today = new Date();
  const cursor = new Date(start);

  while (cursor <= end) {
    const dayDate = new Date(cursor); // valeur figée pour cette itération, utilisée dans la closure du clic
    const dateKey = toDateKey(dayDate);
    const dayEntry = indicators.get(dateKey);
    const isOutside = window.appState.viewMode === 'month' && dayDate.getMonth() !== currentMonth;

    const cell = document.createElement('button');
    cell.type = 'button';
    cell.className = 'cal-day' + (isOutside ? ' outside' : '') + (isSameDay(dayDate, today) ? ' today' : '') + (isSameDay(dayDate, window.appState.selectedDate) ? ' selected' : '');
    cell.dataset.date = dateKey;

    const num = document.createElement('span');
    num.className = 'cal-day-num font-mono text-sm';
    num.textContent = dayDate.getDate();
    cell.appendChild(num);

    if (window.appState.viewMode === 'week') {
      const label = document.createElement('span');
      label.className = 'text-[0.65rem] font-mono text-fonte-muted uppercase';
      label.textContent = JOURS_SEMAINE[(dayDate.getDay() + 6) % 7];
      cell.insertBefore(label, num);
    }

    const dots = document.createElement('span');
    dots.className = 'cal-dots';
    if (dayEntry?.muscu) {
      const dot = document.createElement('span');
      dot.className = 'cal-dot cal-dot-muscu';
      dots.appendChild(dot);
    }
    if (dayEntry?.autre) {
      const dot = document.createElement('span');
      dot.className = 'cal-dot cal-dot-autre';
      dots.appendChild(dot);
    }
    cell.appendChild(dots);

    cell.addEventListener('click', () => {
      window.appState.selectedDate = dayDate;
      // Si on clique un jour "hors mois", on recentre la vue sur son mois.
      if (isOutside) {
        window.appState.viewDate = new Date(dayDate);
      }
      renderCalendar();
      renderDaySummary();
    });

    calGrid.appendChild(cell);
    cursor.setDate(cursor.getDate() + 1);
  }
}

function formatDayTitle(date) {
  const isToday = isSameDay(date, new Date());
  const jour = JOURS_SEMAINE[(date.getDay() + 6) % 7];
  const label = `${jour} ${date.getDate()} ${MOIS_NOMS[date.getMonth()]}`;
  return isToday ? `Aujourd'hui — ${label}` : label;
}

async function renderDaySummary() {
  const date = window.appState.selectedDate;
  daySummaryTitle.textContent = formatDayTitle(date);
  daySummaryContent.textContent = 'Chargement…';

  const dateKey = toDateKey(date);

  try {
    const { data: seancesJour, error } = await supabaseClient
      .from('seances')
      .select('*')
      .eq('date', dateKey)
      .order('heure_debut', { ascending: true });

    if (error) throw error;

    if (!seancesJour || seancesJour.length === 0) {
      daySummaryContent.textContent = 'Aucune séance enregistrée ce jour.';
      return;
    }

    const muscuIds = seancesJour.filter((s) => s.type === 'muscu').map((s) => s.id);
    const autreIds = seancesJour.filter((s) => s.type === 'autre').map((s) => s.id);

    const lines = [];

    if (muscuIds.length > 0) {
      const { data: series, error: seriesError } = await supabaseClient
        .from('series')
        .select('exercice_id, poids_kg, reps, exercices ( nom )')
        .in('seance_id', muscuIds)
        .order('ordre_exercice', { ascending: true })
        .order('ordre', { ascending: true });
      if (seriesError) throw seriesError;

      const parExercice = new Map();
      (series || []).forEach((s) => {
        const nom = s.exercices?.nom || 'Exercice';
        const count = parExercice.get(nom) || 0;
        parExercice.set(nom, count + 1);
      });

      if (parExercice.size > 0) {
        const detail = Array.from(parExercice.entries())
          .map(([nom, n]) => `${nom} (${n} série${n > 1 ? 's' : ''})`)
          .join(' · ');
        lines.push(`Musculation — ${detail}`);
      } else {
        lines.push('Musculation — séance enregistrée sans série.');
      }
    }

    if (autreIds.length > 0) {
      const { data: autres, error: autresError } = await supabaseClient
        .from('autres_sports')
        .select('nom_sport, duree_minutes, metrique')
        .in('seance_id', autreIds);
      if (autresError) throw autresError;

      (autres || []).forEach((a) => {
        const metrique = a.metrique ? ` — ${a.metrique}` : '';
        lines.push(`${a.nom_sport} — ${a.duree_minutes} min${metrique}`);
      });
    }

    daySummaryContent.innerHTML = lines.map((l) => `<div class="mb-1">${l}</div>`).join('');
  } catch (err) {
    console.error('Erreur chargement du résumé du jour :', err);
    daySummaryContent.textContent = 'Impossible de charger les séances de ce jour.';
  }
}

calViewButtons.forEach((btn) => {
  btn.addEventListener('click', () => {
    window.appState.viewMode = btn.dataset.calView;
    renderCalendar();
  });
});

document.getElementById('cal-prev').addEventListener('click', () => {
  const d = window.appState.viewDate;
  if (window.appState.viewMode === 'week') {
    d.setDate(d.getDate() - 7);
  } else {
    d.setMonth(d.getMonth() - 1);
  }
  window.appState.viewDate = new Date(d);
  renderCalendar();
});

document.getElementById('cal-next').addEventListener('click', () => {
  const d = window.appState.viewDate;
  if (window.appState.viewMode === 'week') {
    d.setDate(d.getDate() + 7);
  } else {
    d.setMonth(d.getMonth() + 1);
  }
  window.appState.viewDate = new Date(d);
  renderCalendar();
});

document.getElementById('btn-add-seance').addEventListener('click', () => {
  // Le module de saisie détaillé arrive dans un prochain prompt. En attendant,
  // on bascule sur l'onglet "Séance active" avec le jour sélectionné en contexte.
  document.querySelector('.tab-btn[data-tab="seance"]').click();
});

renderCalendar();
renderDaySummary();

// ---------------------------------------------------------
// 4. Séance de musculation (saisie d'une séance)
// ---------------------------------------------------------

// --- Brouillon local (localStorage) : évite de perdre une séance en cours de
// saisie (pas encore "Terminée") en cas de rechargement de page accidentel,
// de redémarrage du navigateur, etc. Ne concerne que les séances pas encore
// enregistrées côté Supabase (id === null) ; une fois "Terminer" cliqué avec
// succès, le brouillon local est effacé car la donnée est en sécurité en base.
function draftKey(dateKey) {
  return `fonte-draft-muscu-${dateKey}`;
}

function saveDraftNow() {
  if (!currentSeance || currentSeance.id !== null || !currentDateKey) return;
  try {
    localStorage.setItem(draftKey(currentDateKey), JSON.stringify({
      exercices: currentSeance.exercices,
      reposDefaultSecondes: currentSeance.reposDefaultSecondes,
      heure_debut: currentSeance.heure_debut,
      savedAt: new Date().toISOString()
    }));
  } catch (err) {
    console.error('Erreur sauvegarde brouillon local :', err);
  }
}

let draftSaveTimer = null;
function scheduleDraftSave() {
  clearTimeout(draftSaveTimer);
  draftSaveTimer = setTimeout(saveDraftNow, 500);
}

function loadDraft(dateKey) {
  try {
    const raw = localStorage.getItem(draftKey(dateKey));
    return raw ? JSON.parse(raw) : null;
  } catch (err) {
    console.error('Erreur lecture brouillon local :', err);
    return null;
  }
}

function clearDraft(dateKey) {
  try {
    localStorage.removeItem(draftKey(dateKey));
  } catch (err) {
    console.error('Erreur suppression brouillon local :', err);
  }
}

function escapeHtml(str) {
  return String(str).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function makeLocalId() {
  return 'local_' + Math.random().toString(36).slice(2, 10);
}

function defaultSeriesSet() {
  return [
    { localId: makeLocalId(), id: null, type: 'standard', poids_kg: 0, reps: 0 },
    { localId: makeLocalId(), id: null, type: 'standard', poids_kg: 0, reps: 0 },
    { localId: makeLocalId(), id: null, type: 'standard', poids_kg: 0, reps: 0 },
    { localId: makeLocalId(), id: null, type: 'echec', poids_kg: 0, reps: 0 }
  ];
}

// État de la séance en cours de saisie (en mémoire jusqu'à l'enregistrement).
let currentSeance = null;
let timerInterval = null;
let timerStartRef = null;

const seanceDateLabel = document.getElementById('seance-date-label');
const seanceListBar = document.getElementById('seance-list-bar');
const btnTimerStart = document.getElementById('btn-timer-start');
const btnTimerStop = document.getElementById('btn-timer-stop');
const timerElapsed = document.getElementById('timer-elapsed');
const manualDurationInput = document.getElementById('input-manual-duration');
const btnSaveUpdates = document.getElementById('btn-save-updates');
const btnDeleteSeance = document.getElementById('btn-delete-seance');
const exoSearchInput = document.getElementById('exo-search-input');
const exoSearchResults = document.getElementById('exo-search-results');
const seanceExosList = document.getElementById('seance-exercices-list');
const seanceEmptyHint = document.getElementById('seance-empty-hint');
const seanceSaveStatus = document.getElementById('seance-save-status');

// --- Chrono ---
function resetTimerUI() {
  clearInterval(timerInterval);
  timerInterval = null;
  timerElapsed.textContent = '';
  btnTimerStart.disabled = false;
  btnTimerStop.disabled = false;
  manualDurationInput.disabled = false;
  manualDurationInput.value = '';
  btnSaveUpdates.classList.add('hidden');
  btnDeleteSeance.classList.add('hidden');
}

function updateElapsedDisplay() {
  const totalSec = Math.max(0, Math.floor((Date.now() - timerStartRef.getTime()) / 1000));
  const mm = String(Math.floor(totalSec / 60)).padStart(2, '0');
  const ss = String(totalSec % 60).padStart(2, '0');
  timerElapsed.textContent = `${mm}:${ss}`;
}

btnTimerStart.addEventListener('click', () => {
  currentSeance.heure_debut = new Date().toISOString();
  currentSeance.heure_fin = null;
  timerStartRef = new Date(currentSeance.heure_debut);
  clearInterval(timerInterval);
  timerInterval = setInterval(updateElapsedDisplay, 1000);
  updateElapsedDisplay();
  btnTimerStart.disabled = true;
  manualDurationInput.disabled = true;
  manualDurationInput.value = '';
  scheduleDraftSave();
});

btnTimerStop.addEventListener('click', async () => {
  if (currentSeance.heure_debut) {
    const now = new Date();
    currentSeance.heure_fin = now.toISOString();
    currentSeance.duree_minutes = Math.round((now.getTime() - new Date(currentSeance.heure_debut).getTime()) / 60000);
  } else {
    const manual = parseInt(manualDurationInput.value, 10);
    if (!manual || manual <= 0) {
      seanceSaveStatus.textContent = 'Indiquez une durée manuelle ou démarrez le chrono avant de terminer.';
      return;
    }
    currentSeance.duree_minutes = manual;
  }
  clearInterval(timerInterval);
  btnTimerStart.disabled = true;
  btnTimerStop.disabled = true;
  manualDurationInput.disabled = true;
  await saveSeance();
});

btnSaveUpdates.addEventListener('click', () => {
  // Permet de corriger la durée d'une séance déjà terminée (le chrono ne se
  // relance pas, mais la durée saisie manuellement écrase l'ancienne valeur).
  const manual = parseInt(manualDurationInput.value, 10);
  if (manual > 0) currentSeance.duree_minutes = manual;
  saveSeance();
});

btnDeleteSeance.addEventListener('click', () => {
  if (currentSeance?.id) deleteSeance(currentSeance.id);
});

// --- Recherche / création d'exercice ---
let searchDebounceTimer = null;

exoSearchInput.addEventListener('input', () => {
  clearTimeout(searchDebounceTimer);
  const query = exoSearchInput.value.trim();
  if (!query) {
    hideSearchResults();
    return;
  }
  searchDebounceTimer = setTimeout(() => runExerciseSearch(query), 250);
});

document.addEventListener('click', (event) => {
  if (!exoSearchResults.contains(event.target) && event.target !== exoSearchInput) {
    hideSearchResults();
  }
});

function hideSearchResults() {
  exoSearchResults.classList.add('hidden');
  exoSearchResults.innerHTML = '';
}

async function runExerciseSearch(query) {
  try {
    const { data, error } = await supabaseClient
      .from('exercices')
      .select('*')
      .ilike('nom', `%${query}%`)
      .order('nom')
      .limit(8);
    if (error) throw error;
    renderSearchResults(query, data || []);
  } catch (err) {
    console.error('Erreur recherche exercice :', err);
  }
}

function renderSearchResults(query, matches) {
  exoSearchResults.innerHTML = '';

  matches.forEach((exo) => {
    const item = document.createElement('button');
    item.type = 'button';
    item.className = 'w-full text-left px-4 py-2.5 text-sm hover:bg-fonte-panel border-b border-fonte-border last:border-b-0 flex items-center justify-between';
    item.innerHTML = `<span>${escapeHtml(exo.nom)}</span><span class="text-xs font-mono text-fonte-muted">${exo.unite_charge === 'par_cote' ? 'par côté' : 'total'}</span>`;
    item.addEventListener('click', () => {
      addExerciseToSession(exo);
      exoSearchInput.value = '';
      hideSearchResults();
    });
    exoSearchResults.appendChild(item);
  });

  const exactMatch = matches.some((e) => e.nom.trim().toLowerCase() === query.trim().toLowerCase());
  if (!exactMatch && query.trim().length > 0) {
    const createWrap = document.createElement('div');
    createWrap.className = 'p-3 border-t border-fonte-border';
    createWrap.innerHTML = `
      <p class="text-xs font-mono text-fonte-muted mb-2">Créer « ${escapeHtml(query.trim())} » comme nouvel exercice :</p>
      <div class="flex items-center gap-4 mb-2 text-xs font-mono">
        <label class="flex items-center gap-1.5"><input type="radio" name="new-exo-unit" value="total" checked class="accent-fonte-amber"> Poids total</label>
        <label class="flex items-center gap-1.5"><input type="radio" name="new-exo-unit" value="par_cote" class="accent-fonte-amber"> Par côté</label>
      </div>
      <button type="button" data-role="confirm-create"
        class="font-display uppercase tracking-wide text-xs px-3 py-1.5 bg-fonte-amber text-fonte-bg font-medium hover:bg-fonte-amberDark transition-colors">
        Créer et ajouter
      </button>
    `;
    createWrap.querySelector('[data-role="confirm-create"]').addEventListener('click', () => {
      const unit = createWrap.querySelector('input[name="new-exo-unit"]:checked').value;
      createExerciseAndAdd(query.trim(), unit);
    });
    exoSearchResults.appendChild(createWrap);
  }

  exoSearchResults.classList.remove('hidden');
}

async function createExerciseAndAdd(nom, uniteCharge) {
  try {
    const { data, error } = await supabaseClient
      .from('exercices')
      .insert({ nom, unite_charge: uniteCharge })
      .select()
      .single();
    if (error) throw error;
    addExerciseToSession(data);
    exoSearchInput.value = '';
    hideSearchResults();
  } catch (err) {
    console.error('Erreur création exercice :', err);
    if (err.code === '23505') {
      seanceSaveStatus.textContent = `Un exercice nommé « ${nom} » existe déjà : recherchez-le plutôt que de le recréer.`;
    } else {
      seanceSaveStatus.textContent = "Échec de la création de l'exercice (voir console).";
    }
  }
}

function addExerciseToSession(exo) {
  const already = currentSeance.exercices.find((e) => e.exercice_id === exo.id);
  if (already) {
    seanceSaveStatus.textContent = `« ${exo.nom} » est déjà dans cette séance.`;
    return;
  }
  currentSeance.exercices.push({
    exercice_id: exo.id,
    nom: exo.nom,
    unite_charge: exo.unite_charge,
    series: defaultSeriesSet()
  });
  renderExercicesList();
  scheduleDraftSave();
}

// --- Historique (3 dernières séances sur un exercice) ---
async function loadHistory(exerciceId, panelEl) {
  panelEl.textContent = 'Chargement…';
  try {
    const { data: rows, error } = await supabaseClient
      .from('series')
      .select('seance_id, poids_kg, reps, type, cible_nom, seances ( date )')
      .eq('exercice_id', exerciceId);
    if (error) throw error;

    const bySeance = new Map();
    (rows || []).forEach((r) => {
      const date = r.seances?.date;
      if (!date) return;
      if (!bySeance.has(r.seance_id)) bySeance.set(r.seance_id, { date, cible: r.cible_nom || null, series: [] });
      bySeance.get(r.seance_id).series.push({ poids_kg: r.poids_kg, reps: r.reps, type: r.type });
    });

    const last3 = Array.from(bySeance.values())
      .sort((a, b) => (a.date < b.date ? 1 : -1))
      .slice(0, 3);

    if (last3.length === 0) {
      panelEl.textContent = 'Aucun historique pour cet exercice.';
      return;
    }

    panelEl.innerHTML = last3
      .map((s) => {
        const detail = s.series
          .map((se) => `${se.poids_kg}kg×${se.reps}${se.type === 'echec' ? ' (échec)' : ''}`)
          .join(' · ');
        const cibleTag = s.cible ? ` <span class="text-fonte-amber">[${escapeHtml(s.cible)}]</span>` : '';
        return `<div class="mb-1"><span class="text-fonte-text">${s.date}</span>${cibleTag} — ${detail}</div>`;
      })
      .join('');
  } catch (err) {
    console.error('Erreur historique exercice :', err);
    panelEl.textContent = "Erreur de chargement de l'historique.";
  }
}

// --- Rendu de la liste d'exercices / séries ---
function renderExercicesList() {
  seanceExosList.innerHTML = '';
  if (!currentSeance.exercices.length) {
    seanceExosList.appendChild(seanceEmptyHint);
    return;
  }
  currentSeance.exercices.forEach((exo, index) => {
    seanceExosList.appendChild(buildExerciceBlock(exo, index, currentSeance.exercices.length));
  });
}

function buildSerieRow(exo, serie, refreshRows) {
  const row = document.createElement('div');
  row.className = 'flex items-center gap-2';

  const badge = document.createElement('span');
  badge.className = 'flex flex-col leading-tight w-14 shrink-0';
  const typeLabel = document.createElement('span');
  typeLabel.className = 'text-[0.65rem] font-mono uppercase ' + (serie.type === 'echec' ? 'text-fonte-amber' : 'text-fonte-muted');
  typeLabel.textContent = serie.type === 'echec' ? 'Échec' : 'Std';
  badge.appendChild(typeLabel);
  const cibleSerie = targetForSerie(parseCibleMotif(exo.cible_motif), exo.series.indexOf(serie));
  if (cibleSerie) {
    const cibleLabel = document.createElement('span');
    cibleLabel.className = 'text-[0.65rem] font-mono text-fonte-text';
    cibleLabel.title = 'Cible de répétitions';
    cibleLabel.textContent = '→ ' + cibleSerie;
    badge.appendChild(cibleLabel);
  }
  row.appendChild(badge);

  const poidsInput = document.createElement('input');
  poidsInput.type = 'number';
  poidsInput.min = '0';
  poidsInput.step = '0.5';
  poidsInput.value = serie.poids_kg;
  poidsInput.className = 'w-20 bg-fonte-panel2 border border-fonte-border text-sm font-mono px-2 py-1 focus:outline-none focus:border-fonte-amber';
  poidsInput.addEventListener('input', () => { serie.poids_kg = parseFloat(poidsInput.value) || 0; scheduleDraftSave(); });
  row.appendChild(poidsInput);

  const kgLabel = document.createElement('span');
  kgLabel.className = 'text-xs font-mono text-fonte-muted';
  kgLabel.textContent = 'kg';
  row.appendChild(kgLabel);

  const repsInput = document.createElement('input');
  repsInput.type = 'number';
  repsInput.min = '0';
  repsInput.value = serie.reps;
  repsInput.className = 'w-16 bg-fonte-panel2 border border-fonte-border text-sm font-mono px-2 py-1 focus:outline-none focus:border-fonte-amber';
  repsInput.addEventListener('input', () => { serie.reps = parseInt(repsInput.value, 10) || 0; scheduleDraftSave(); });
  row.appendChild(repsInput);

  const repsLabel = document.createElement('span');
  repsLabel.className = 'text-xs font-mono text-fonte-muted';
  repsLabel.textContent = 'reps';
  row.appendChild(repsLabel);

  const actionsWrap = document.createElement('div');
  actionsWrap.className = 'ml-auto flex items-center gap-1.5';

  const btnRest = document.createElement('button');
  btnRest.type = 'button';
  btnRest.className = 'font-mono text-xs px-2 py-1 border border-fonte-border text-fonte-muted hover:text-fonte-amber hover:border-fonte-amber transition-colors';
  btnRest.title = 'Lancer le timer de repos';
  btnRest.textContent = '⏱';
  btnRest.addEventListener('click', () => {
    startRestTimer(currentSeance.reposDefaultSecondes || 90);
  });
  actionsWrap.appendChild(btnRest);

  const btnRemove = document.createElement('button');
  btnRemove.type = 'button';
  btnRemove.className = 'text-fonte-muted hover:text-fonte-amber transition-colors text-lg leading-none';
  btnRemove.setAttribute('aria-label', 'Supprimer la série');
  btnRemove.textContent = '×';
  btnRemove.addEventListener('click', () => {
    exo.series = exo.series.filter((s) => s !== serie);
    refreshRows();
    scheduleDraftSave();
  });
  actionsWrap.appendChild(btnRemove);
  row.appendChild(actionsWrap);

  return row;
}

// Déplace l'exercice d'une position (direction = -1 pour monter, +1 pour descendre).
function moveExerciceInSeance(exo, direction) {
  const list = currentSeance.exercices;
  const from = list.indexOf(exo);
  const to = from + direction;
  if (from < 0 || to < 0 || to >= list.length) return;
  [list[from], list[to]] = [list[to], list[from]];
  renderExercicesList();
  scheduleDraftSave();
}

function buildExerciceBlock(exo, index, total) {
  const wrap = document.createElement('div');
  wrap.className = 'bg-fonte-panel border border-fonte-border p-4';

  const header = document.createElement('div');
  header.className = 'flex items-center mb-3 gap-3';

  // Colonne d'ordre : ▲ / numéro / ▼
  const orderCol = document.createElement('div');
  orderCol.className = 'flex flex-col items-center shrink-0';
  const arrowClass = 'text-fonte-muted hover:text-fonte-amber transition-colors disabled:opacity-25 disabled:cursor-not-allowed text-xs leading-none px-2 py-1';

  const btnUp = document.createElement('button');
  btnUp.type = 'button';
  btnUp.className = arrowClass;
  btnUp.textContent = '▲';
  btnUp.setAttribute('aria-label', "Monter l'exercice");
  btnUp.disabled = index === 0;
  btnUp.addEventListener('click', () => moveExerciceInSeance(exo, -1));

  const orderNum = document.createElement('span');
  orderNum.className = 'font-mono text-sm text-fonte-amber';
  orderNum.textContent = String(index + 1);

  const btnDown = document.createElement('button');
  btnDown.type = 'button';
  btnDown.className = arrowClass;
  btnDown.textContent = '▼';
  btnDown.setAttribute('aria-label', "Descendre l'exercice");
  btnDown.disabled = index === total - 1;
  btnDown.addEventListener('click', () => moveExerciceInSeance(exo, 1));

  orderCol.appendChild(btnUp);
  orderCol.appendChild(orderNum);
  orderCol.appendChild(btnDown);
  header.appendChild(orderCol);

  const titleBox = document.createElement('div');
  titleBox.className = 'flex-1 min-w-0';
  titleBox.innerHTML = `
    <h3 class="font-display text-base uppercase tracking-wide">${escapeHtml(exo.nom)}</h3>
    <span class="text-xs font-mono text-fonte-muted">${exo.unite_charge === 'par_cote' ? 'Charge par côté' : 'Charge totale'}</span>
  `;
  header.appendChild(titleBox);

  const btnGroup = document.createElement('div');
  btnGroup.className = 'flex items-center gap-2 shrink-0';

  const btnHistory = document.createElement('button');
  btnHistory.type = 'button';
  btnHistory.className = 'font-mono text-xs px-3 py-1.5 border border-fonte-border hover:border-fonte-amber transition-colors';
  btnHistory.textContent = 'Historique';

  const btnRemoveExo = document.createElement('button');
  btnRemoveExo.type = 'button';
  btnRemoveExo.className = 'font-mono text-xs px-3 py-1.5 border border-fonte-border text-fonte-muted hover:text-fonte-amber hover:border-fonte-amber transition-colors';
  btnRemoveExo.textContent = 'Retirer';

  btnGroup.appendChild(btnHistory);
  btnGroup.appendChild(btnRemoveExo);
  header.appendChild(btnGroup);
  wrap.appendChild(header);

  wrap.appendChild(buildCibleRow(exo));

  const historyPanel = document.createElement('div');
  historyPanel.className = 'hidden bg-fonte-panel2 border border-fonte-border p-3 mb-3 text-xs font-mono text-fonte-muted';
  wrap.appendChild(historyPanel);

  const rowsContainer = document.createElement('div');
  rowsContainer.className = 'space-y-1.5 mb-3';
  wrap.appendChild(rowsContainer);

  function refreshRows() {
    rowsContainer.innerHTML = '';
    exo.series.forEach((serie) => rowsContainer.appendChild(buildSerieRow(exo, serie, refreshRows)));
  }
  refreshRows();

  const btnRow = document.createElement('div');
  btnRow.className = 'flex gap-2';

  const btnAddSerie = document.createElement('button');
  btnAddSerie.type = 'button';
  btnAddSerie.className = 'font-mono text-xs px-3 py-1.5 border border-fonte-border hover:border-fonte-amber transition-colors';
  btnAddSerie.textContent = '+ Série';
  btnAddSerie.addEventListener('click', () => {
    exo.series.push({ localId: makeLocalId(), id: null, type: 'standard', poids_kg: 0, reps: 0 });
    refreshRows();
    scheduleDraftSave();
  });

  const btnAddEchec = document.createElement('button');
  btnAddEchec.type = 'button';
  btnAddEchec.className = 'font-mono text-xs px-3 py-1.5 border border-fonte-border hover:border-fonte-amber transition-colors';
  btnAddEchec.textContent = "+ Série à l'échec";
  btnAddEchec.addEventListener('click', () => {
    exo.series.push({ localId: makeLocalId(), id: null, type: 'echec', poids_kg: 0, reps: 0 });
    refreshRows();
    scheduleDraftSave();
  });

  btnRow.appendChild(btnAddSerie);
  btnRow.appendChild(btnAddEchec);
  wrap.appendChild(btnRow);

  btnHistory.addEventListener('click', async () => {
    const isHidden = historyPanel.classList.contains('hidden');
    historyPanel.classList.toggle('hidden');
    if (isHidden) await loadHistory(exo.exercice_id, historyPanel);
  });

  btnRemoveExo.addEventListener('click', () => {
    currentSeance.exercices = currentSeance.exercices.filter((e) => e !== exo);
    renderExercicesList();
    scheduleDraftSave();
  });

  return wrap;
}

// --- Chargement d'une séance existante pour le jour sélectionné ---
async function loadExistingSeries(seanceId) {
  const { data: series, error } = await supabaseClient
    .from('series')
    .select('*, exercices ( id, nom, unite_charge )')
    .eq('seance_id', seanceId)
    .order('ordre_exercice', { ascending: true })
    .order('ordre', { ascending: true });
  if (error) {
    console.error('Erreur chargement des séries existantes :', error);
    return;
  }

  const byExercice = new Map();
  (series || []).forEach((s) => {
    const exo = s.exercices;
    if (!exo) return;
    if (!byExercice.has(exo.id)) {
      byExercice.set(exo.id, { exercice_id: exo.id, nom: exo.nom, unite_charge: exo.unite_charge, cible_nom: s.cible_nom || null, cible_motif: s.cible_motif || null, series: [] });
    }
    byExercice.get(exo.id).series.push({
      localId: makeLocalId(), id: s.id, type: s.type, poids_kg: Number(s.poids_kg), reps: s.reps
    });
  });
  currentSeance.exercices = Array.from(byExercice.values());
}

// --- Gestion de plusieurs séances de muscu possibles sur un même jour ---
let currentDateKey = null;
let seancesOfDay = [];

function seanceChipLabel(seance, index) {
  if (seance.heure_debut) {
    const t = new Date(seance.heure_debut);
    const hh = String(t.getHours()).padStart(2, '0');
    const mm = String(t.getMinutes()).padStart(2, '0');
    return `${hh}:${mm} · ${seance.duree_minutes ?? '?'} min`;
  }
  return `Séance ${index + 1} · ${seance.duree_minutes ?? '?'} min`;
}

function renderSeanceListBar() {
  seanceListBar.innerHTML = '';

  seancesOfDay.forEach((s, index) => {
    const isActive = currentSeance && currentSeance.id === s.id;
    const chipWrap = document.createElement('div');
    chipWrap.className = 'flex items-stretch border transition-colors ' +
      (isActive ? 'border-fonte-amber' : 'border-fonte-border hover:border-fonte-amber');

    const chipLabel = document.createElement('button');
    chipLabel.type = 'button';
    chipLabel.className = 'font-mono text-xs px-3 py-1.5 ' + (isActive ? 'text-fonte-amber' : 'text-fonte-muted');
    chipLabel.textContent = seanceChipLabel(s, index);
    chipLabel.addEventListener('click', () => loadSeanceById(s.id));
    chipWrap.appendChild(chipLabel);

    const chipDelete = document.createElement('button');
    chipDelete.type = 'button';
    chipDelete.className = 'px-2 text-fonte-muted hover:text-fonte-amber border-l border-fonte-border transition-colors leading-none';
    chipDelete.textContent = '×';
    chipDelete.title = 'Supprimer cette séance';
    chipDelete.addEventListener('click', (event) => {
      event.stopPropagation();
      deleteSeance(s.id);
    });
    chipWrap.appendChild(chipDelete);

    seanceListBar.appendChild(chipWrap);
  });

  const btnNew = document.createElement('button');
  btnNew.type = 'button';
  const isNewActive = currentSeance && currentSeance.id === null;
  btnNew.className = 'font-mono text-xs px-3 py-1.5 border transition-colors ' +
    (isNewActive
      ? 'border-fonte-amber bg-fonte-amber text-fonte-bg font-medium'
      : 'border-fonte-border text-fonte-text hover:border-fonte-amber');
  btnNew.textContent = '+ Nouvelle séance';
  btnNew.addEventListener('click', () => startNewSeance(true));
  seanceListBar.appendChild(btnNew);
}

// --- Suppression d'une séance (depuis une puce ou depuis le panneau principal) ---
async function deleteSeance(seanceId) {
  if (!window.confirm('Supprimer définitivement cette séance et toutes ses séries ?')) return;
  try {
    // La suppression en cascade (ON DELETE CASCADE dans schema.sql) efface aussi
    // automatiquement les lignes "series" rattachées à cette séance.
    const { error } = await supabaseClient.from('seances').delete().eq('id', seanceId);
    if (error) throw error;

    renderCalendar();
    renderDaySummary();
    await refreshSeancesOfDay();

    if (currentSeance && currentSeance.id === seanceId) {
      startNewSeance(true);
    } else {
      renderSeanceListBar();
    }
  } catch (err) {
    console.error('Erreur suppression séance :', err);
    seanceSaveStatus.textContent = 'Échec de la suppression (voir console).';
  }
}

async function refreshSeancesOfDay() {
  try {
    const { data, error } = await supabaseClient
      .from('seances')
      .select('*')
      .eq('date', currentDateKey)
      .eq('type', 'muscu')
      .order('heure_debut', { ascending: true });
    if (error) throw error;
    seancesOfDay = data || [];
  } catch (err) {
    console.error('Erreur chargement des séances du jour :', err);
    seancesOfDay = [];
  }
  renderSeanceListBar();
}

function startNewSeance(discardDraft) {
  if (discardDraft && currentDateKey) clearDraft(currentDateKey);
  currentSeance = { id: null, date: currentDateKey, heure_debut: null, heure_fin: null, duree_minutes: null, exercices: [], reposDefaultSecondes: 90 };
  resetTimerUI();
  seanceSaveStatus.textContent = '';
  updateSeanceReposLabel();
  renderExercicesList();
  renderSeanceListBar();
}

async function loadSeanceById(seanceId) {
  const existing = seancesOfDay.find((s) => s.id === seanceId);
  if (!existing) return;

  resetTimerUI();
  seanceSaveStatus.textContent = '';
  currentSeance = {
    id: existing.id,
    date: currentDateKey,
    heure_debut: existing.heure_debut,
    heure_fin: existing.heure_fin,
    duree_minutes: existing.duree_minutes,
    exercices: [],
    reposDefaultSecondes: 90
  };
  await loadExistingSeries(existing.id);
  updateSeanceReposLabel();

  // Une séance déjà enregistrée est considérée comme terminée : le chrono
  // ne se relance pas (pour ne pas fausser l'heure de début d'origine), mais la
  // durée reste corrigible manuellement, tout comme les séries.
  btnTimerStart.disabled = true;
  btnTimerStop.disabled = true;
  manualDurationInput.disabled = false;
  manualDurationInput.value = existing.duree_minutes ?? '';
  timerElapsed.textContent = existing.duree_minutes ? `${existing.duree_minutes} min (enregistrée)` : 'Enregistrée';
  btnSaveUpdates.classList.remove('hidden');
  btnDeleteSeance.classList.remove('hidden');

  renderExercicesList();
  renderSeanceListBar();
}

async function initSeanceView() {
  const date = window.appState.selectedDate;
  currentDateKey = toDateKey(date);
  seanceDateLabel.textContent = `Séance du ${formatDayTitle(date)}`;

  await refreshSeancesOfDay();
  // On repart toujours sur une séance neuve en arrivant sur l'onglet : les séances
  // déjà enregistrées restent accessibles via les puces ci-dessus, sans bloquer
  // la possibilité d'en démarrer une nouvelle le même jour.
  startNewSeance();

  // Un brouillon local (séance en cours, pas encore "Terminée") a-t-il été
  // laissé sur ce jour par une session précédente (rechargement de page,
  // redémarrage du navigateur...) ? Si oui, on le restaure en priorité et on
  // n'auto-charge pas la fétiche par-dessus.
  const draft = loadDraft(currentDateKey);
  if (draft && Array.isArray(draft.exercices) && draft.exercices.length > 0) {
    currentSeance.exercices = draft.exercices;
    currentSeance.reposDefaultSecondes = draft.reposDefaultSecondes || 90;
    currentSeance.heure_debut = draft.heure_debut || null;
    updateSeanceReposLabel();
    renderExercicesList();
    seanceSaveStatus.textContent = 'Brouillon restauré automatiquement (séance retrouvée après une fermeture/rechargement).';

    if (draft.heure_debut) {
      timerStartRef = new Date(draft.heure_debut);
      clearInterval(timerInterval);
      timerInterval = setInterval(updateElapsedDisplay, 1000);
      updateElapsedDisplay();
      btnTimerStart.disabled = true;
      manualDurationInput.disabled = true;
    }
  } else {
    // L'auto-chargement de la fétiche du jour n'a lieu qu'ici (arrivée sur l'onglet,
    // sans brouillon en attente), jamais lors d'un clic manuel sur "+ Nouvelle séance",
    // pour ne pas remplir une séance que l'utilisateur voulait justement laisser vide.
    maybeAutoLoadFetiche();
  }
}

// --- Sauvegarde (appelée à la fin de la séance, ou depuis "Enregistrer les modifications") ---
async function saveSeance() {
  seanceSaveStatus.textContent = 'Enregistrement…';
  try {
    const payload = {
      date: currentSeance.date,
      type: 'muscu',
      heure_debut: currentSeance.heure_debut,
      heure_fin: currentSeance.heure_fin,
      duree_minutes: currentSeance.duree_minutes
    };

    let seanceId = currentSeance.id;
    if (seanceId) {
      const { error } = await supabaseClient.from('seances').update(payload).eq('id', seanceId);
      if (error) throw error;
    } else {
      const { data, error } = await supabaseClient.from('seances').insert(payload).select().single();
      if (error) throw error;
      seanceId = data.id;
      currentSeance.id = seanceId;
    }

    // Stratégie simple et robuste : on remplace entièrement les séries de cette
    // séance plutôt que de tenter un diff ligne à ligne avec la base.
    const { error: deleteError } = await supabaseClient.from('series').delete().eq('seance_id', seanceId);
    if (deleteError) throw deleteError;

    const rowsToInsert = [];
    currentSeance.exercices.forEach((exo, exoIndex) => {
      exo.series.forEach((s, index) => {
        rowsToInsert.push({
          seance_id: seanceId,
          exercice_id: exo.exercice_id,
          type: s.type,
          poids_kg: s.poids_kg,
          reps: s.reps,
          ordre: index,
          ordre_exercice: exoIndex,
          cible_nom: exo.cible_nom || null,
          cible_motif: exo.cible_motif || null
        });
      });
    });

    if (rowsToInsert.length > 0) {
      const { error: insertError } = await supabaseClient.from('series').insert(rowsToInsert);
      if (insertError) throw insertError;
    }

    seanceSaveStatus.textContent = `Séance enregistrée (${rowsToInsert.length} série(s) sur ${currentSeance.exercices.length} exercice(s)).`;
    btnSaveUpdates.classList.remove('hidden');
    btnDeleteSeance.classList.remove('hidden');
    manualDurationInput.disabled = true;
    clearDraft(currentSeance.date); // la donnée est désormais en sécurité en base
    // Les badges, le résumé du calendrier et la liste des séances du jour doivent
    // refléter cette sauvegarde (nouvelle séance ou mise à jour d'une existante).
    renderCalendar();
    renderDaySummary();
    await refreshSeancesOfDay();
  } catch (err) {
    console.error('Erreur sauvegarde séance :', err);
    seanceSaveStatus.textContent = "Échec de l'enregistrement (voir console).";
  }
}

document.querySelector('.tab-btn[data-tab="seance"]').addEventListener('click', () => {
  initSeanceView();
  initAutreView();
});

// ---------------------------------------------------------
// 5. Sports complémentaires (autres sports)
// ---------------------------------------------------------
let exercicesAutresLookup = new Map(); // id -> { id, sport, nom, unite }
let currentAutreEntry = null;
let autresOfDay = [];
let selectedAutreExercice = null; // { id, sport, nom, unite } en cours de sélection dans le formulaire

const autreListBar = document.getElementById('autre-list-bar');
const autreExoSearchInput = document.getElementById('autre-exo-search-input');
const autreExoSearchResults = document.getElementById('autre-exo-search-results');
const autreSelectedLabel = document.getElementById('autre-selected-label');
const autreDureeInput = document.getElementById('autre-duree');
const autreValeurInput = document.getElementById('autre-valeur');
const autreValeurUnite = document.getElementById('autre-valeur-unite');
const autreNotesInput = document.getElementById('autre-notes');
const btnSaveAutre = document.getElementById('btn-save-autre');
const btnDeleteAutre = document.getElementById('btn-delete-autre');
const autreSaveStatus = document.getElementById('autre-save-status');

async function ensureExercicesAutresLookup(ids) {
  const missing = [...new Set(ids)].filter((id) => id && !exercicesAutresLookup.has(id));
  if (missing.length === 0) return;
  try {
    const { data, error } = await supabaseClient.from('exercices_autres').select('*').in('id', missing);
    if (error) throw error;
    (data || []).forEach((exo) => exercicesAutresLookup.set(exo.id, exo));
  } catch (err) {
    console.error('Erreur résolution des exercices (autres sports) :', err);
  }
}

function autreExoLabel(exo) {
  return `${exo.sport} — ${exo.nom}`;
}

function hideAutreSearchResults() {
  autreExoSearchResults.classList.add('hidden');
  autreExoSearchResults.innerHTML = '';
}

let autreSearchDebounce = null;
autreExoSearchInput.addEventListener('input', () => {
  clearTimeout(autreSearchDebounce);
  const query = autreExoSearchInput.value.trim();
  if (!query) {
    hideAutreSearchResults();
    return;
  }
  autreSearchDebounce = setTimeout(() => runAutreExoSearch(query), 250);
});

document.addEventListener('click', (event) => {
  if (!autreExoSearchResults.contains(event.target) && event.target !== autreExoSearchInput) {
    hideAutreSearchResults();
  }
});

async function runAutreExoSearch(query) {
  try {
    const { data, error } = await supabaseClient
      .from('exercices_autres')
      .select('*')
      .or(`nom.ilike.%${query}%,sport.ilike.%${query}%`)
      .order('sport')
      .limit(10);
    if (error) throw error;
    renderAutreExoSearchResults(query, data || []);
  } catch (err) {
    console.error('Erreur recherche exercice (autre sport) :', err);
  }
}

function renderAutreExoSearchResults(query, matches) {
  autreExoSearchResults.innerHTML = '';

  matches.forEach((exo) => {
    const item = document.createElement('button');
    item.type = 'button';
    item.className = 'w-full text-left px-4 py-2.5 text-sm hover:bg-fonte-panel border-b border-fonte-border last:border-b-0';
    item.textContent = autreExoLabel(exo);
    item.addEventListener('click', () => {
      selectAutreExercice(exo);
      autreExoSearchInput.value = '';
      hideAutreSearchResults();
    });
    autreExoSearchResults.appendChild(item);
  });

  if (query.trim().length > 0) {
    const createWrap = document.createElement('div');
    createWrap.className = 'p-3 border-t border-fonte-border';
    createWrap.innerHTML = `
      <p class="text-xs font-mono text-fonte-muted mb-2">Créer un nouvel exercice pour « ${escapeHtml(query.trim())} » :</p>
      <div class="grid grid-cols-2 gap-2 mb-2">
        <input type="text" data-role="new-sport" placeholder="Sport (ex: Course à pied)"
          class="bg-fonte-panel border border-fonte-border text-xs px-2 py-1.5 focus:outline-none focus:border-fonte-amber" />
        <input type="text" data-role="new-nom" placeholder="Exercice (ex: Fractionné)" value="${escapeHtml(query.trim())}"
          class="bg-fonte-panel border border-fonte-border text-xs px-2 py-1.5 focus:outline-none focus:border-fonte-amber" />
      </div>
      <div class="flex items-center gap-2 mb-2">
        <input type="text" data-role="new-unite" placeholder="Unité de la métrique (ex: km, longueurs) — optionnel"
          class="flex-1 bg-fonte-panel border border-fonte-border text-xs px-2 py-1.5 focus:outline-none focus:border-fonte-amber" />
      </div>
      <button type="button" data-role="confirm-create"
        class="font-display uppercase tracking-wide text-xs px-3 py-1.5 bg-fonte-amber text-fonte-bg font-medium hover:bg-fonte-amberDark transition-colors">
        Créer et sélectionner
      </button>
    `;
    createWrap.querySelector('[data-role="confirm-create"]').addEventListener('click', () => {
      const sport = createWrap.querySelector('[data-role="new-sport"]').value.trim();
      const nom = createWrap.querySelector('[data-role="new-nom"]').value.trim();
      const unite = createWrap.querySelector('[data-role="new-unite"]').value.trim();
      if (!sport || !nom) {
        autreSaveStatus.textContent = 'Le sport et le nom de l\'exercice sont obligatoires pour en créer un nouveau.';
        return;
      }
      createExerciceAutreAndSelect(sport, nom, unite || null);
    });
    autreExoSearchResults.appendChild(createWrap);
  }

  autreExoSearchResults.classList.remove('hidden');
}

async function createExerciceAutreAndSelect(sport, nom, unite) {
  try {
    const { data, error } = await supabaseClient
      .from('exercices_autres')
      .insert({ sport, nom, unite })
      .select()
      .single();
    if (error) throw error;
    exercicesAutresLookup.set(data.id, data);
    selectAutreExercice(data);
    hideAutreSearchResults();
  } catch (err) {
    console.error('Erreur création exercice (autre sport) :', err);
    if (err.code === '23505') {
      autreSaveStatus.textContent = `« ${sport} — ${nom} » existe déjà : recherchez-le plutôt que de le recréer.`;
    } else {
      autreSaveStatus.textContent = "Échec de la création de l'exercice (voir console).";
    }
  }
}

function selectAutreExercice(exo) {
  selectedAutreExercice = exo;
  autreSelectedLabel.textContent = `Exercice sélectionné : ${autreExoLabel(exo)}`;
  autreValeurUnite.textContent = exo.unite ? `(${exo.unite})` : '';
}

// --- Liste des entrées "autre sport" du jour ---
function autreChipLabel(entry) {
  return `${entry.exercice_label} · ${entry.duree_minutes} min`;
}

function renderAutreListBar() {
  autreListBar.innerHTML = '';

  autresOfDay.forEach((entry) => {
    const isActive = currentAutreEntry && currentAutreEntry.id === entry.id;
    const chipWrap = document.createElement('div');
    chipWrap.className = 'flex items-stretch border transition-colors ' +
      (isActive ? 'border-fonte-amber' : 'border-fonte-border hover:border-fonte-amber');

    const chipLabel = document.createElement('button');
    chipLabel.type = 'button';
    chipLabel.className = 'font-mono text-xs px-3 py-1.5 ' + (isActive ? 'text-fonte-amber' : 'text-fonte-muted');
    chipLabel.textContent = autreChipLabel(entry);
    chipLabel.addEventListener('click', () => loadAutreEntryById(entry.id));
    chipWrap.appendChild(chipLabel);

    const chipDelete = document.createElement('button');
    chipDelete.type = 'button';
    chipDelete.className = 'px-2 text-fonte-muted hover:text-fonte-amber border-l border-fonte-border transition-colors leading-none';
    chipDelete.textContent = '×';
    chipDelete.title = 'Supprimer cette entrée';
    chipDelete.addEventListener('click', (event) => {
      event.stopPropagation();
      deleteAutreEntry(entry.id);
    });
    chipWrap.appendChild(chipDelete);

    autreListBar.appendChild(chipWrap);
  });

  const btnNew = document.createElement('button');
  btnNew.type = 'button';
  const isNewActive = currentAutreEntry && currentAutreEntry.id === null;
  btnNew.className = 'font-mono text-xs px-3 py-1.5 border transition-colors ' +
    (isNewActive
      ? 'border-fonte-amber bg-fonte-amber text-fonte-bg font-medium'
      : 'border-fonte-border text-fonte-text hover:border-fonte-amber');
  btnNew.textContent = '+ Nouvelle entrée';
  btnNew.addEventListener('click', () => startNewAutreEntry());
  autreListBar.appendChild(btnNew);
}

async function refreshAutresOfDay() {
  try {
    const { data: seancesAutres, error } = await supabaseClient
      .from('seances')
      .select('id, duree_minutes')
      .eq('date', currentDateKey)
      .eq('type', 'autre');
    if (error) throw error;

    const seanceIds = (seancesAutres || []).map((s) => s.id);
    if (seanceIds.length === 0) {
      autresOfDay = [];
      renderAutreListBar();
      return;
    }

    const { data: rows, error: rowsError } = await supabaseClient
      .from('autres_sports')
      .select('*')
      .in('seance_id', seanceIds);
    if (rowsError) throw rowsError;

    await ensureExercicesAutresLookup((rows || []).map((r) => r.exercice_autre_id));

    autresOfDay = (rows || []).map((r) => {
      const exo = exercicesAutresLookup.get(r.exercice_autre_id);
      return {
        id: r.seance_id,
        autreRowId: r.id,
        exercice_autre_id: r.exercice_autre_id,
        exercice_label: exo ? autreExoLabel(exo) : '(exercice supprimé)',
        exercice_unite: exo ? exo.unite : null,
        duree_minutes: r.duree_minutes,
        valeur_metrique: r.valeur_metrique,
        notes: r.notes
      };
    });
  } catch (err) {
    console.error('Erreur chargement des autres sports du jour :', err);
    autresOfDay = [];
  }
  renderAutreListBar();
}

function startNewAutreEntry() {
  currentAutreEntry = null;
  selectedAutreExercice = null;
  autreSelectedLabel.textContent = 'Aucun exercice sélectionné.';
  autreValeurUnite.textContent = '';
  autreDureeInput.value = '';
  autreValeurInput.value = '';
  autreNotesInput.value = '';
  autreSaveStatus.textContent = '';
  btnDeleteAutre.classList.add('hidden');
  renderAutreListBar();
}

function loadAutreEntryById(seanceId) {
  const entry = autresOfDay.find((e) => e.id === seanceId);
  if (!entry) return;

  currentAutreEntry = entry;
  const exo = exercicesAutresLookup.get(entry.exercice_autre_id);
  selectedAutreExercice = exo || { id: entry.exercice_autre_id, sport: '', nom: entry.exercice_label, unite: entry.exercice_unite };
  autreSelectedLabel.textContent = `Exercice sélectionné : ${entry.exercice_label}`;
  autreValeurUnite.textContent = entry.exercice_unite ? `(${entry.exercice_unite})` : '';
  autreDureeInput.value = entry.duree_minutes ?? '';
  autreValeurInput.value = entry.valeur_metrique ?? '';
  autreNotesInput.value = entry.notes || '';
  autreSaveStatus.textContent = '';
  btnDeleteAutre.classList.remove('hidden');
  renderAutreListBar();
}

async function initAutreView() {
  if (!currentDateKey) return; // pas encore initialisé côté musculation
  await refreshAutresOfDay();
  startNewAutreEntry();
}

btnSaveAutre.addEventListener('click', async () => {
  if (!selectedAutreExercice) {
    autreSaveStatus.textContent = 'Sélectionnez (ou créez) un exercice avant d\'enregistrer.';
    return;
  }
  const duree = parseInt(autreDureeInput.value, 10);
  if (!duree || duree <= 0) {
    autreSaveStatus.textContent = 'La durée est obligatoire.';
    return;
  }
  const valeur = autreValeurInput.value.trim() === '' ? null : parseFloat(autreValeurInput.value);
  const notes = autreNotesInput.value.trim() || null;

  autreSaveStatus.textContent = 'Enregistrement…';
  try {
    let seanceId = currentAutreEntry?.id || null;
    const seancePayload = { date: currentDateKey, type: 'autre', duree_minutes: duree };

    if (seanceId) {
      const { error } = await supabaseClient.from('seances').update(seancePayload).eq('id', seanceId);
      if (error) throw error;
    } else {
      const { data, error } = await supabaseClient.from('seances').insert(seancePayload).select().single();
      if (error) throw error;
      seanceId = data.id;
    }

    const autrePayload = {
      seance_id: seanceId,
      exercice_autre_id: selectedAutreExercice.id,
      duree_minutes: duree,
      valeur_metrique: valeur,
      notes
    };

    if (currentAutreEntry?.autreRowId) {
      const { error } = await supabaseClient.from('autres_sports').update(autrePayload).eq('id', currentAutreEntry.autreRowId);
      if (error) throw error;
    } else {
      const { error } = await supabaseClient.from('autres_sports').insert(autrePayload);
      if (error) throw error;
    }

    autreSaveStatus.textContent = 'Entrée enregistrée.';
    renderCalendar();
    renderDaySummary();
    await refreshAutresOfDay();
    const saved = autresOfDay.find((e) => e.id === seanceId);
    if (saved) loadAutreEntryById(saved.id);
  } catch (err) {
    console.error('Erreur enregistrement autre sport :', err);
    autreSaveStatus.textContent = "Échec de l'enregistrement (voir console).";
  }
});

btnDeleteAutre.addEventListener('click', () => {
  if (currentAutreEntry?.id) deleteAutreEntry(currentAutreEntry.id);
});

async function deleteAutreEntry(seanceId) {
  if (!window.confirm('Supprimer définitivement cette entrée ?')) return;
  try {
    // La suppression en cascade efface aussi la ligne "autres_sports" associée.
    const { error } = await supabaseClient.from('seances').delete().eq('id', seanceId);
    if (error) throw error;

    renderCalendar();
    renderDaySummary();
    await refreshAutresOfDay();

    if (currentAutreEntry && currentAutreEntry.id === seanceId) {
      startNewAutreEntry();
    } else {
      renderAutreListBar();
    }
  } catch (err) {
    console.error('Erreur suppression autre sport :', err);
    autreSaveStatus.textContent = 'Échec de la suppression (voir console).';
  }
}

// ---------------------------------------------------------
// 6. Séances fétiches (modèles de séances)
// ---------------------------------------------------------
const WEEKDAY_KEYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']; // indexé sur Date.getDay()
const JOUR_LABELS = {
  Monday: 'Lundi', Tuesday: 'Mardi', Wednesday: 'Mercredi', Thursday: 'Jeudi',
  Friday: 'Vendredi', Saturday: 'Samedi', Sunday: 'Dimanche'
};

function weekdayKeyForDate(date) {
  return WEEKDAY_KEYS[date.getDay()];
}

let fetichesCache = [];
let exercicesLookup = new Map(); // id -> { id, nom, unite_charge }, alimenté à la demande
let editingFeticheId = null;
let modalFeticheExos = []; // [{ id, nom, unite_charge }], dans l'ordre choisi

const fetichesListEl = document.getElementById('fetiches-list');
const fetichesEmptyHint = document.getElementById('fetiches-empty-hint');
const feticheModal = document.getElementById('fetiche-modal');
const feticheModalTitle = document.getElementById('fetiche-modal-title');
const feticheModalNom = document.getElementById('fetiche-modal-nom');
const feticheModalRepos = document.getElementById('fetiche-modal-repos');
const feticheModalJour = document.getElementById('fetiche-modal-jour');
const feticheExoSearchInput = document.getElementById('fetiche-exo-search-input');
const feticheExoSearchResults = document.getElementById('fetiche-exo-search-results');
const feticheModalExosList = document.getElementById('fetiche-modal-exos-list');
const feticheModalExosEmpty = document.getElementById('fetiche-modal-exos-empty');
const feticheModalStatus = document.getElementById('fetiche-modal-status');
const btnDeleteFetiche = document.getElementById('btn-delete-fetiche');
const feticheQuickSelect = document.getElementById('fetiche-quick-select');
const btnLoadFetiche = document.getElementById('btn-load-fetiche');
const seanceReposLabel = document.getElementById('seance-repos-label');

async function ensureExercicesLookup(ids) {
  const missing = [...new Set(ids)].filter((id) => id && !exercicesLookup.has(id));
  if (missing.length === 0) return;
  try {
    const { data, error } = await supabaseClient.from('exercices').select('*').in('id', missing);
    if (error) throw error;
    (data || []).forEach((exo) => exercicesLookup.set(exo.id, exo));
  } catch (err) {
    console.error('Erreur résolution des exercices :', err);
  }
}

async function loadFetichesCache() {
  try {
    const { data, error } = await supabaseClient.from('fetiches').select('*').order('nom');
    if (error) throw error;
    fetichesCache = data || [];
    const allIds = fetichesCache.flatMap((f) => f.exercices_ids_json || []);
    await ensureExercicesLookup(allIds);
  } catch (err) {
    console.error('Erreur chargement des fétiches :', err);
    fetichesCache = [];
  }
  renderFetichesList();
  renderFeticheQuickSelect();
}

function renderFeticheQuickSelect() {
  const previousValue = feticheQuickSelect.value;
  feticheQuickSelect.innerHTML = '<option value="">Charger une fétiche…</option>';
  fetichesCache.filter((f) => !f.archivee).forEach((f) => {
    const opt = document.createElement('option');
    opt.value = f.id;
    opt.textContent = f.nom;
    feticheQuickSelect.appendChild(opt);
  });
  feticheQuickSelect.value = fetichesCache.some((f) => !f.archivee && f.id === previousValue) ? previousValue : '';
}

function updateSeanceReposLabel() {
  seanceReposLabel.textContent = `Repos par défaut : ${currentSeance?.reposDefaultSecondes ?? 90}s`;
}

let archivedOpen = false;
const fetichesStatus = document.getElementById('fetiches-status');
const fetichesArchivedBlock = document.getElementById('fetiches-archived-block');
const fetichesArchivedList = document.getElementById('fetiches-archived-list');
const archivedToggleLabel = document.getElementById('archived-toggle-label');
const archivedChevron = document.getElementById('archived-chevron');

function buildFeticheCard(f, archived) {
  const ids = f.exercices_ids_json || [];
  const cibles = f.cibles_json || {};
  const items = ids.map((id, i) => {
    const nom = exercicesLookup.get(id)?.nom || '?';
    const c = cibles[id];
    return `${i + 1}. ${nom}${c ? ` [${c.nom}]` : ''}`;
  });
  const jourLabel = f.jour_defaut ? JOUR_LABELS[f.jour_defaut] : 'Aucun jour par défaut';

  const card = document.createElement('div');
  card.className = 'bg-fonte-panel border p-4 ' + (archived ? 'border-dashed border-fonte-border' : 'border-fonte-border');
  const btn = 'font-mono text-xs px-3 py-1.5 border border-fonte-border transition-colors';
  const btnMuted = btn + ' text-fonte-muted hover:text-fonte-amber hover:border-fonte-amber';
  const btnNormal = btn + ' hover:border-fonte-amber';
  card.innerHTML = `
    <div class="flex flex-wrap items-start justify-between gap-3 mb-2">
      <div>
        <h3 class="font-display text-base uppercase tracking-wide">${escapeHtml(f.nom)}</h3>
        <p class="text-xs font-mono text-fonte-muted mt-1">${jourLabel}${archived ? ' (ignoré tant qu\'archivée)' : ''} · repos ${f.repos_default_secondes ?? '—'}s · ${ids.length} exercice(s)</p>
      </div>
      <div class="flex flex-wrap gap-2 shrink-0">
        ${archived
          ? `<button type="button" data-role="restore" class="${btnNormal}">Restaurer</button>`
          : `<button type="button" data-role="edit" class="${btnNormal}">Modifier</button>
             <button type="button" data-role="archive" class="${btnMuted}">Archiver</button>`}
        ${archived ? `<button type="button" data-role="edit" class="${btnMuted}">Modifier</button>` : ''}
        <button type="button" data-role="delete" class="${btnMuted}">Supprimer</button>
      </div>
    </div>
    <p class="text-xs font-mono text-fonte-muted">${items.length ? escapeHtml(items.join('  ·  ')) : 'Aucun exercice dans ce modèle.'}</p>
  `;
  card.querySelector('[data-role="edit"]').addEventListener('click', () => openFeticheModal(f));
  card.querySelector('[data-role="delete"]').addEventListener('click', () => deleteFetiche(f));
  card.querySelector('[data-role="archive"]')?.addEventListener('click', () => setFeticheArchived(f, true));
  card.querySelector('[data-role="restore"]')?.addEventListener('click', () => setFeticheArchived(f, false));
  return card;
}

function renderFetichesList() {
  const actives = fetichesCache.filter((f) => !f.archivee);
  const archivees = fetichesCache.filter((f) => f.archivee);

  fetichesListEl.innerHTML = '';
  if (actives.length === 0) {
    fetichesListEl.appendChild(fetichesEmptyHint);
  } else {
    actives.forEach((f) => fetichesListEl.appendChild(buildFeticheCard(f, false)));
  }

  fetichesArchivedBlock.classList.toggle('hidden', archivees.length === 0);
  archivedToggleLabel.textContent = `Archivées (${archivees.length})`;
  archivedChevron.textContent = archivedOpen ? '▾' : '▸';
  fetichesArchivedList.classList.toggle('hidden', !archivedOpen);
  fetichesArchivedList.innerHTML = '';
  archivees.forEach((f) => fetichesArchivedList.appendChild(buildFeticheCard(f, true)));
}

document.getElementById('btn-toggle-archived').addEventListener('click', () => {
  archivedOpen = !archivedOpen;
  renderFetichesList();
});

async function setFeticheArchived(fetiche, archived) {
  fetichesStatus.textContent = archived ? 'Archivage…' : 'Restauration…';
  try {
    const { error } = await supabaseClient.from('fetiches').update({ archivee: archived }).eq('id', fetiche.id);
    if (error) throw error;
    await loadFetichesCache();
    fetichesStatus.textContent = archived
      ? `« ${fetiche.nom} » archivée : retrouvez-la dans « Archivées » en bas de page.`
      : `« ${fetiche.nom} » restaurée.`;
  } catch (err) {
    console.error('Erreur archivage fétiche :', err);
    fetichesStatus.textContent = "Échec de l'opération (voir console). La migration SQL a-t-elle été exécutée ?";
  }
}

// --- Modale de création / édition ---
function renderFeticheModalExosList() {
  feticheModalExosList.innerHTML = '';
  if (modalFeticheExos.length === 0) {
    feticheModalExosList.appendChild(feticheModalExosEmpty);
    return;
  }

  modalFeticheExos.forEach((exo, index) => {
    const row = document.createElement('div');
    row.className = 'flex items-center gap-2';

    const label = document.createElement('span');
    label.className = 'text-sm flex-1';
    label.innerHTML = `<span class="font-mono text-fonte-amber mr-2">${index + 1}.</span>${escapeHtml(exo.nom)}`;
    row.appendChild(label);

    const unitTag = document.createElement('span');
    unitTag.className = 'text-xs font-mono text-fonte-muted';
    unitTag.textContent = exo.unite_charge === 'par_cote' ? 'par côté' : 'total';
    row.appendChild(unitTag);

    const btnUp = document.createElement('button');
    btnUp.type = 'button';
    btnUp.className = 'text-fonte-muted hover:text-fonte-amber transition-colors disabled:opacity-30 disabled:cursor-not-allowed px-1';
    btnUp.textContent = '↑';
    btnUp.disabled = index === 0;
    btnUp.addEventListener('click', () => {
      [modalFeticheExos[index - 1], modalFeticheExos[index]] = [modalFeticheExos[index], modalFeticheExos[index - 1]];
      renderFeticheModalExosList();
    });
    row.appendChild(btnUp);

    const btnDown = document.createElement('button');
    btnDown.type = 'button';
    btnDown.className = 'text-fonte-muted hover:text-fonte-amber transition-colors disabled:opacity-30 disabled:cursor-not-allowed px-1';
    btnDown.textContent = '↓';
    btnDown.disabled = index === modalFeticheExos.length - 1;
    btnDown.addEventListener('click', () => {
      [modalFeticheExos[index + 1], modalFeticheExos[index]] = [modalFeticheExos[index], modalFeticheExos[index + 1]];
      renderFeticheModalExosList();
    });
    row.appendChild(btnDown);

    const btnRemove = document.createElement('button');
    btnRemove.type = 'button';
    btnRemove.className = 'text-fonte-muted hover:text-fonte-amber transition-colors text-lg leading-none px-1';
    btnRemove.textContent = '×';
    btnRemove.addEventListener('click', () => {
      modalFeticheExos.splice(index, 1);
      renderFeticheModalExosList();
    });
    row.appendChild(btnRemove);

    const item = document.createElement('div');
    item.className = 'bg-fonte-panel2 border border-fonte-border px-3 py-1.5';
    item.appendChild(row);
    item.appendChild(buildCibleRow(exo, renderFeticheModalExosList, 'mt-2 mb-1'));
    feticheModalExosList.appendChild(item);
  });
}

function hideFeticheSearchResults() {
  feticheExoSearchResults.classList.add('hidden');
  feticheExoSearchResults.innerHTML = '';
}

let feticheSearchDebounce = null;
feticheExoSearchInput.addEventListener('input', () => {
  clearTimeout(feticheSearchDebounce);
  const query = feticheExoSearchInput.value.trim();
  if (!query) {
    hideFeticheSearchResults();
    return;
  }
  feticheSearchDebounce = setTimeout(() => runFeticheExoSearch(query), 250);
});

document.addEventListener('click', (event) => {
  if (!feticheExoSearchResults.contains(event.target) && event.target !== feticheExoSearchInput) {
    hideFeticheSearchResults();
  }
});

async function runFeticheExoSearch(query) {
  try {
    const { data, error } = await supabaseClient
      .from('exercices')
      .select('*')
      .ilike('nom', `%${query}%`)
      .order('nom')
      .limit(8);
    if (error) throw error;
    renderFeticheExoSearchResults(query, data || []);
  } catch (err) {
    console.error('Erreur recherche exercice (fétiche) :', err);
  }
}

function renderFeticheExoSearchResults(query, matches) {
  feticheExoSearchResults.innerHTML = '';

  matches.forEach((exo) => {
    const item = document.createElement('button');
    item.type = 'button';
    item.className = 'w-full text-left px-3 py-2 text-sm hover:bg-fonte-panel border-b border-fonte-border last:border-b-0 flex items-center justify-between';
    item.innerHTML = `<span>${escapeHtml(exo.nom)}</span><span class="text-xs font-mono text-fonte-muted">${exo.unite_charge === 'par_cote' ? 'par côté' : 'total'}</span>`;
    item.addEventListener('click', () => {
      addExoToFeticheModal(exo);
      feticheExoSearchInput.value = '';
      hideFeticheSearchResults();
    });
    feticheExoSearchResults.appendChild(item);
  });

  const exactMatch = matches.some((e) => e.nom.trim().toLowerCase() === query.trim().toLowerCase());
  if (!exactMatch && query.trim().length > 0) {
    const createWrap = document.createElement('div');
    createWrap.className = 'p-3 border-t border-fonte-border';
    createWrap.innerHTML = `
      <p class="text-xs font-mono text-fonte-muted mb-2">Créer « ${escapeHtml(query.trim())} » comme nouvel exercice :</p>
      <div class="flex items-center gap-4 mb-2 text-xs font-mono">
        <label class="flex items-center gap-1.5"><input type="radio" name="new-exo-unit-fetiche" value="total" checked class="accent-fonte-amber"> Poids total</label>
        <label class="flex items-center gap-1.5"><input type="radio" name="new-exo-unit-fetiche" value="par_cote" class="accent-fonte-amber"> Par côté</label>
      </div>
      <button type="button" data-role="confirm-create"
        class="font-display uppercase tracking-wide text-xs px-3 py-1.5 bg-fonte-amber text-fonte-bg font-medium hover:bg-fonte-amberDark transition-colors">
        Créer et ajouter
      </button>
    `;
    createWrap.querySelector('[data-role="confirm-create"]').addEventListener('click', () => {
      const unit = createWrap.querySelector('input[name="new-exo-unit-fetiche"]:checked').value;
      createExerciseAndAddToFetiche(query.trim(), unit);
    });
    feticheExoSearchResults.appendChild(createWrap);
  }

  feticheExoSearchResults.classList.remove('hidden');
}

async function createExerciseAndAddToFetiche(nom, uniteCharge) {
  try {
    const { data, error } = await supabaseClient
      .from('exercices')
      .insert({ nom, unite_charge: uniteCharge })
      .select()
      .single();
    if (error) throw error;
    exercicesLookup.set(data.id, data);
    addExoToFeticheModal(data);
    feticheExoSearchInput.value = '';
    hideFeticheSearchResults();
  } catch (err) {
    console.error('Erreur création exercice (fétiche) :', err);
    if (err.code === '23505') {
      feticheModalStatus.textContent = `Un exercice nommé « ${nom} » existe déjà : recherchez-le plutôt que de le recréer.`;
    } else {
      feticheModalStatus.textContent = "Échec de la création de l'exercice (voir console).";
    }
  }
}

function addExoToFeticheModal(exo) {
  if (modalFeticheExos.some((e) => e.id === exo.id)) return;
  modalFeticheExos.push({ id: exo.id, nom: exo.nom, unite_charge: exo.unite_charge, cible_nom: null, cible_motif: null });
  renderFeticheModalExosList();
}

function openFeticheModal(fetiche) {
  editingFeticheId = fetiche ? fetiche.id : null;
  feticheModalTitle.textContent = fetiche ? 'Modifier la fétiche' : 'Nouvelle fétiche';
  feticheModalNom.value = fetiche ? fetiche.nom : '';
  feticheModalRepos.value = fetiche ? (fetiche.repos_default_secondes ?? 90) : 90;
  feticheModalJour.value = fetiche ? (fetiche.jour_defaut || '') : '';
  feticheModalStatus.textContent = '';
  btnDeleteFetiche.classList.toggle('hidden', !fetiche);

  const ids = fetiche ? (fetiche.exercices_ids_json || []) : [];
  const ciblesSauvees = (fetiche && fetiche.cibles_json) || {};
  modalFeticheExos = ids.map((id) => {
    const exo = exercicesLookup.get(id);
    const c = ciblesSauvees[id] || null;
    const base = exo
      ? { id: exo.id, nom: exo.nom, unite_charge: exo.unite_charge }
      : { id, nom: '(exercice introuvable)', unite_charge: 'total' };
    return { ...base, cible_nom: c ? c.nom : null, cible_motif: c ? c.motif : null };
  });
  renderFeticheModalExosList();

  feticheModal.classList.remove('hidden');
  feticheModalNom.focus();
}

function closeFeticheModal() {
  feticheModal.classList.add('hidden');
  editingFeticheId = null;
  modalFeticheExos = [];
  hideFeticheSearchResults();
}

document.getElementById('btn-new-fetiche').addEventListener('click', () => openFeticheModal(null));
document.getElementById('btn-close-fetiche-modal').addEventListener('click', closeFeticheModal);
document.getElementById('btn-cancel-fetiche').addEventListener('click', closeFeticheModal);
feticheModal.addEventListener('click', (event) => {
  if (event.target === feticheModal) closeFeticheModal();
});

document.getElementById('btn-save-fetiche').addEventListener('click', async () => {
  const nom = feticheModalNom.value.trim();
  if (!nom) {
    feticheModalStatus.textContent = 'Le nom est obligatoire.';
    return;
  }

  const payload = {
    nom,
    jour_defaut: feticheModalJour.value || null,
    exercices_ids_json: modalFeticheExos.map((e) => e.id),
    // Cible par défaut de chaque exercice : { idExercice: { nom, motif } }
    cibles_json: Object.fromEntries(
      modalFeticheExos.filter((e) => e.cible_nom).map((e) => [e.id, { nom: e.cible_nom, motif: e.cible_motif }])
    ),
    repos_default_secondes: parseInt(feticheModalRepos.value, 10) || null
  };

  feticheModalStatus.textContent = 'Enregistrement…';
  try {
    if (editingFeticheId) {
      const { error } = await supabaseClient.from('fetiches').update(payload).eq('id', editingFeticheId);
      if (error) throw error;
    } else {
      const { error } = await supabaseClient.from('fetiches').insert(payload);
      if (error) throw error;
    }
    closeFeticheModal();
    await loadFetichesCache();
  } catch (err) {
    console.error('Erreur enregistrement fétiche :', err);
    feticheModalStatus.textContent = "Échec de l'enregistrement (voir console).";
  }
});

btnDeleteFetiche.addEventListener('click', async () => {
  if (!editingFeticheId) return;
  if (!window.confirm('Supprimer définitivement cette séance fétiche ? Les séances déjà enregistrées ne sont pas affectées.')) return;
  try {
    const { error } = await supabaseClient.from('fetiches').delete().eq('id', editingFeticheId);
    if (error) throw error;
    closeFeticheModal();
    await loadFetichesCache();
  } catch (err) {
    console.error('Erreur suppression fétiche :', err);
    feticheModalStatus.textContent = 'Échec de la suppression (voir console).';
  }
});

async function deleteFetiche(fetiche) {
  if (!window.confirm(`Supprimer « ${fetiche.nom} » ? Les séances déjà enregistrées ne sont pas affectées.`)) return;
  try {
    const { error } = await supabaseClient.from('fetiches').delete().eq('id', fetiche.id);
    if (error) throw error;
    await loadFetichesCache();
  } catch (err) {
    console.error('Erreur suppression fétiche :', err);
  }
}

document.querySelector('.tab-btn[data-tab="fetiches"]').addEventListener('click', () => {
  loadFetichesCache();
});

// --- Application d'une fétiche à la séance du jour (sans jamais modifier le modèle) ---
async function applyFeticheToSession(fetiche, isAuto) {
  const ids = fetiche.exercices_ids_json || [];
  await ensureExercicesLookup(ids);

  let addedCount = 0;
  ids.forEach((id) => {
    const exo = exercicesLookup.get(id);
    if (!exo) return;
    const already = currentSeance.exercices.some((e) => e.exercice_id === exo.id);
    if (!already) {
      const cibleDefaut = (fetiche.cibles_json || {})[exo.id] || null;
      currentSeance.exercices.push({
        exercice_id: exo.id,
        nom: exo.nom,
        unite_charge: exo.unite_charge,
        cible_nom: cibleDefaut ? cibleDefaut.nom : null,
        cible_motif: cibleDefaut ? cibleDefaut.motif : null,
        series: defaultSeriesSet()
      });
      addedCount += 1;
    }
  });

  if (fetiche.repos_default_secondes) {
    currentSeance.reposDefaultSecondes = fetiche.repos_default_secondes;
    updateSeanceReposLabel();
  }

  renderExercicesList();
  scheduleDraftSave();
  seanceSaveStatus.textContent = isAuto
    ? `Fétiche « ${fetiche.nom} » chargée automatiquement (jour par défaut) — ${addedCount} exercice(s) ajouté(s).`
    : `Fétiche « ${fetiche.nom} » chargée — ${addedCount} exercice(s) ajouté(s).`;
}

function maybeAutoLoadFetiche() {
  if (!currentSeance || currentSeance.exercices.length > 0) return;
  const weekday = weekdayKeyForDate(window.appState.selectedDate);
  const match = fetichesCache.find((f) => !f.archivee && f.jour_defaut === weekday);
  if (match) applyFeticheToSession(match, true);
}

btnLoadFetiche.addEventListener('click', () => {
  const id = feticheQuickSelect.value;
  if (!id) return;
  const fetiche = fetichesCache.find((f) => f.id === id);
  if (fetiche) applyFeticheToSession(fetiche, false);
});

// ---------------------------------------------------------
// 7. Timer de repos
// ---------------------------------------------------------
let restTimerInterval = null;
let restTimerRemaining = 0;
let restTimerTotal = 0;
let restTimerRunning = false;

const restTimerBar = document.getElementById('rest-timer-bar');
const restTimerDisplay = document.getElementById('rest-timer-display');
const restTimerProgress = document.getElementById('rest-timer-progress');
const btnRestMinus = document.getElementById('btn-rest-minus');
const btnRestPlus = document.getElementById('btn-rest-plus');
const btnRestPause = document.getElementById('btn-rest-pause');
const btnRestReset = document.getElementById('btn-rest-reset');
const btnRestClose = document.getElementById('btn-rest-close');

function formatMMSS(totalSeconds) {
  const s = Math.max(0, Math.round(totalSeconds));
  const mm = String(Math.floor(s / 60)).padStart(2, '0');
  const ss = String(s % 60).padStart(2, '0');
  return `${mm}:${ss}`;
}

function updateRestTimerDisplay() {
  restTimerDisplay.textContent = formatMMSS(restTimerRemaining);
  const pct = restTimerTotal > 0 ? Math.max(0, Math.min(1, restTimerRemaining / restTimerTotal)) : 0;
  restTimerProgress.style.width = `${pct * 100}%`;
}

function playRestEndAlert() {
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    const oscillator = ctx.createOscillator();
    const gain = ctx.createGain();
    oscillator.type = 'sine';
    oscillator.frequency.value = 880;
    gain.gain.setValueAtTime(0.25, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.5);
    oscillator.connect(gain);
    gain.connect(ctx.destination);
    oscillator.start();
    oscillator.stop(ctx.currentTime + 0.5);
    oscillator.onended = () => ctx.close();
  } catch (err) {
    console.error('Bip indisponible sur cet appareil :', err);
  }
  if (navigator.vibrate) {
    try { navigator.vibrate([200, 100, 200]); } catch (err) { /* vibration indisponible, sans conséquence */ }
  }
}

function tickRestTimer() {
  restTimerRemaining -= 1;
  if (restTimerRemaining <= 0) {
    restTimerRemaining = 0;
    updateRestTimerDisplay();
    clearInterval(restTimerInterval);
    restTimerInterval = null;
    restTimerRunning = false;
    btnRestPause.textContent = 'Relancer';
    restTimerBar.classList.add('rest-done');
    playRestEndAlert();
    return;
  }
  updateRestTimerDisplay();
}

function startRestTimer(seconds) {
  restTimerTotal = seconds;
  restTimerRemaining = seconds;
  restTimerRunning = true;
  restTimerBar.classList.remove('rest-done', 'hidden');
  btnRestPause.textContent = 'Pause';
  updateRestTimerDisplay();
  clearInterval(restTimerInterval);
  restTimerInterval = setInterval(tickRestTimer, 1000);
}

btnRestPause.addEventListener('click', () => {
  if (restTimerRunning) {
    clearInterval(restTimerInterval);
    restTimerInterval = null;
    restTimerRunning = false;
    btnRestPause.textContent = 'Reprendre';
  } else {
    if (restTimerRemaining <= 0) restTimerRemaining = restTimerTotal;
    restTimerRunning = true;
    restTimerBar.classList.remove('rest-done');
    restTimerInterval = setInterval(tickRestTimer, 1000);
    btnRestPause.textContent = 'Pause';
  }
});

btnRestReset.addEventListener('click', () => startRestTimer(restTimerTotal || 90));
btnRestPlus.addEventListener('click', () => {
  restTimerRemaining += 15;
  restTimerTotal = Math.max(restTimerTotal, restTimerRemaining);
  updateRestTimerDisplay();
});
btnRestMinus.addEventListener('click', () => {
  restTimerRemaining = Math.max(0, restTimerRemaining - 15);
  updateRestTimerDisplay();
});
btnRestClose.addEventListener('click', () => {
  clearInterval(restTimerInterval);
  restTimerInterval = null;
  restTimerBar.classList.add('hidden');
});

// Chargement initial des fétiches (nécessaire pour l'auto-application au jour par défaut).
loadFetichesCache();

// ---------------------------------------------------------
// 8. Bilan hebdomadaire
// ---------------------------------------------------------
let bilanWeekStart = startOfWeek(new Date()); // toujours calculé à la volée : consultable pour n'importe quelle semaine, passée ou future
let bilanFilter = 'tout'; // 'tout' | 'muscu' | 'autre'

const bilanPeriodLabel = document.getElementById('bilan-period-label');
const bilanFilterButtons = document.querySelectorAll('.bilan-filter-btn');
const bilanTempsTotal = document.getElementById('bilan-temps-total');
const bilanVolumeTotal = document.getElementById('bilan-volume-total');
const bilanJoursBody = document.getElementById('bilan-jours-body');
const bilanSportsDetail = document.getElementById('bilan-sports-detail');

function formatDureeHM(totalMinutes) {
  const h = Math.floor(totalMinutes / 60);
  const m = totalMinutes % 60;
  if (h === 0) return `${m} min`;
  return `${h} h ${String(m).padStart(2, '0')}`;
}

function updateBilanFilterUI() {
  bilanFilterButtons.forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.bilanFilter === bilanFilter);
  });
}

async function renderBilan() {
  updateBilanFilterUI();
  const weekEnd = new Date(bilanWeekStart);
  weekEnd.setDate(weekEnd.getDate() + 6);
  bilanPeriodLabel.textContent = `${bilanWeekStart.getDate()} ${MOIS_NOMS[bilanWeekStart.getMonth()]} – ${weekEnd.getDate()} ${MOIS_NOMS[weekEnd.getMonth()]} ${weekEnd.getFullYear()}`;

  const startKey = toDateKey(bilanWeekStart);
  const endKey = toDateKey(weekEnd);

  try {
    // Temps par jour et par type, sur toute la semaine.
    const { data: seancesSemaine, error } = await supabaseClient
      .from('seances')
      .select('date, type, duree_minutes')
      .gte('date', startKey)
      .lte('date', endKey);
    if (error) throw error;

    const parJour = new Map(); // dateKey -> { muscu: minutes, autre: minutes }
    for (let i = 0; i < 7; i++) {
      const d = new Date(bilanWeekStart);
      d.setDate(d.getDate() + i);
      parJour.set(toDateKey(d), { muscu: 0, autre: 0 });
    }
    (seancesSemaine || []).forEach((s) => {
      const entry = parJour.get(s.date);
      if (!entry) return;
      if (s.type === 'muscu') entry.muscu += s.duree_minutes || 0;
      if (s.type === 'autre') entry.autre += s.duree_minutes || 0;
    });

    let totalMuscu = 0;
    let totalAutre = 0;
    parJour.forEach((v) => { totalMuscu += v.muscu; totalAutre += v.autre; });
    const totalTout = totalMuscu + totalAutre;

    const displayedTotal = bilanFilter === 'muscu' ? totalMuscu : bilanFilter === 'autre' ? totalAutre : totalTout;
    bilanTempsTotal.textContent = formatDureeHM(displayedTotal);

    // Tableau détail par jour
    bilanJoursBody.innerHTML = '';
    let cursor = new Date(bilanWeekStart);
    for (let i = 0; i < 7; i++) {
      const dateKey = toDateKey(cursor);
      const v = parJour.get(dateKey);
      const tr = document.createElement('tr');
      tr.className = 'border-t border-fonte-border';
      tr.innerHTML = `
        <td class="py-1.5 pr-3">${JOURS_SEMAINE[(cursor.getDay() + 6) % 7]} ${cursor.getDate()}</td>
        <td class="py-1.5 pr-3">${v.muscu ? formatDureeHM(v.muscu) : '—'}</td>
        <td class="py-1.5 pr-3">${v.autre ? formatDureeHM(v.autre) : '—'}</td>
        <td class="py-1.5 text-fonte-text">${(v.muscu + v.autre) ? formatDureeHM(v.muscu + v.autre) : '—'}</td>
      `;
      bilanJoursBody.appendChild(tr);
      cursor = new Date(cursor);
      cursor.setDate(cursor.getDate() + 1);
    }

    // Volume musculation (score = Σ reps × poids sur toutes les séries de la semaine)
    const muscuSeanceIds = (seancesSemaine || []).filter((s) => s.type === 'muscu');
    // On a besoin des id, pas seulement date/type : nouvelle requête ciblée.
    const { data: seancesMuscuIds, error: idsError } = await supabaseClient
      .from('seances')
      .select('id')
      .gte('date', startKey)
      .lte('date', endKey)
      .eq('type', 'muscu');
    if (idsError) throw idsError;

    let volumeTotal = 0;
    const ids = (seancesMuscuIds || []).map((s) => s.id);
    if (ids.length > 0) {
      const { data: seriesSemaine, error: seriesError } = await supabaseClient
        .from('series')
        .select('poids_kg, reps')
        .in('seance_id', ids);
      if (seriesError) throw seriesError;
      volumeTotal = (seriesSemaine || []).reduce((sum, s) => sum + (s.poids_kg || 0) * (s.reps || 0), 0);
    }
    bilanVolumeTotal.textContent = Math.round(volumeTotal).toLocaleString('fr-FR') + ' kg';

    // Répartition des autres sports de la semaine
    if (ids.length === 0 && totalAutre === 0) {
      // rien à faire, message par défaut déjà en place plus bas
    }
    const { data: seancesAutresSemaine, error: autresIdsError } = await supabaseClient
      .from('seances')
      .select('id')
      .gte('date', startKey)
      .lte('date', endKey)
      .eq('type', 'autre');
    if (autresIdsError) throw autresIdsError;

    const autreIds = (seancesAutresSemaine || []).map((s) => s.id);
    if (autreIds.length === 0) {
      bilanSportsDetail.textContent = 'Aucune donnée pour cette semaine.';
    } else {
      const { data: autresRows, error: autresRowsError } = await supabaseClient
        .from('autres_sports')
        .select('exercice_autre_id, duree_minutes')
        .in('seance_id', autreIds);
      if (autresRowsError) throw autresRowsError;

      await ensureExercicesAutresLookup((autresRows || []).map((r) => r.exercice_autre_id));

      const parSport = new Map(); // sport -> { minutes, count }
      (autresRows || []).forEach((r) => {
        const exo = exercicesAutresLookup.get(r.exercice_autre_id);
        const sport = exo ? exo.sport : 'Autre';
        const entry = parSport.get(sport) || { minutes: 0, count: 0 };
        entry.minutes += r.duree_minutes || 0;
        entry.count += 1;
        parSport.set(sport, entry);
      });

      bilanSportsDetail.innerHTML = Array.from(parSport.entries())
        .map(([sport, v]) => `<div class="mb-1"><span class="text-fonte-text">${escapeHtml(sport)}</span> — ${formatDureeHM(v.minutes)} (${v.count} séance${v.count > 1 ? 's' : ''})</div>`)
        .join('');
    }
  } catch (err) {
    console.error('Erreur calcul du bilan hebdomadaire :', err);
    bilanTempsTotal.textContent = '—';
    bilanVolumeTotal.textContent = '—';
  }
}

document.getElementById('bilan-prev').addEventListener('click', () => {
  bilanWeekStart.setDate(bilanWeekStart.getDate() - 7);
  bilanWeekStart = new Date(bilanWeekStart);
  renderBilan();
});
document.getElementById('bilan-next').addEventListener('click', () => {
  bilanWeekStart.setDate(bilanWeekStart.getDate() + 7);
  bilanWeekStart = new Date(bilanWeekStart);
  renderBilan();
});
document.getElementById('bilan-today').addEventListener('click', () => {
  bilanWeekStart = startOfWeek(new Date());
  renderBilan();
});
bilanFilterButtons.forEach((btn) => {
  btn.addEventListener('click', () => {
    bilanFilter = btn.dataset.bilanFilter;
    renderBilan();
  });
});

document.querySelector('.tab-btn[data-tab="bilan"]').addEventListener('click', () => renderBilan());

// ---------------------------------------------------------
// 9. Suivi (graphiques de progression)
// ---------------------------------------------------------
let suiviSelection = []; // [{ kind: 'muscu'|'autre', id, label, unite? }]
let suiviAllMuscu = [];
let suiviAllAutres = [];
const suiviChartInstances = new Map(); // clé "kind:id" -> instance Chart.js

const suiviSearchInput = document.getElementById('suivi-search-input');
const suiviSearchResults = document.getElementById('suivi-search-results');
const suiviSelectedChips = document.getElementById('suivi-selected-chips');
const suiviChartsContainer = document.getElementById('suivi-charts-container');
const suiviEmptyHint = document.getElementById('suivi-empty-hint');

async function loadSuiviCatalogue() {
  try {
    const [muscuRes, autresRes] = await Promise.all([
      supabaseClient.from('exercices').select('*').order('nom'),
      supabaseClient.from('exercices_autres').select('*').order('sport').order('nom')
    ]);
    if (muscuRes.error) throw muscuRes.error;
    if (autresRes.error) throw autresRes.error;
    suiviAllMuscu = muscuRes.data || [];
    suiviAllAutres = autresRes.data || [];
  } catch (err) {
    console.error('Erreur chargement du catalogue Suivi :', err);
  }
}

function hideSuiviResults() {
  suiviSearchResults.classList.add('hidden');
  suiviSearchResults.innerHTML = '';
}

let suiviSearchDebounce = null;
suiviSearchInput.addEventListener('input', () => {
  clearTimeout(suiviSearchDebounce);
  const query = suiviSearchInput.value.trim().toLowerCase();
  if (!query) {
    hideSuiviResults();
    return;
  }
  suiviSearchDebounce = setTimeout(() => renderSuiviSearchResults(query), 150);
});

document.addEventListener('click', (event) => {
  if (!suiviSearchResults.contains(event.target) && event.target !== suiviSearchInput) {
    hideSuiviResults();
  }
});

function renderSuiviSearchResults(query) {
  suiviSearchResults.innerHTML = '';

  const muscuMatches = suiviAllMuscu.filter((e) => e.nom.toLowerCase().includes(query));
  const autresMatches = suiviAllAutres.filter((e) => autreExoLabel(e).toLowerCase().includes(query));

  if (muscuMatches.length === 0 && autresMatches.length === 0) {
    const empty = document.createElement('p');
    empty.className = 'px-4 py-3 text-xs font-mono text-fonte-muted';
    empty.textContent = 'Aucun exercice trouvé.';
    suiviSearchResults.appendChild(empty);
    suiviSearchResults.classList.remove('hidden');
    return;
  }

  function addGroup(title, items, kind) {
    if (items.length === 0) return;
    const header = document.createElement('div');
    header.className = 'px-4 py-1.5 text-[0.65rem] font-mono uppercase text-fonte-muted bg-fonte-panel sticky top-0';
    header.textContent = title;
    suiviSearchResults.appendChild(header);

    items.forEach((item) => {
      const label = kind === 'muscu' ? item.nom : autreExoLabel(item);
      const already = suiviSelection.some((s) => s.kind === kind && s.id === item.id);
      const row = document.createElement('button');
      row.type = 'button';
      row.className = 'w-full text-left px-4 py-2 text-sm hover:bg-fonte-panel border-b border-fonte-border last:border-b-0 flex items-center justify-between' + (already ? ' opacity-40' : '');
      row.innerHTML = `<span>${escapeHtml(label)}</span>${already ? '<span class="text-xs font-mono text-fonte-muted">déjà suivi</span>' : ''}`;
      if (!already) {
        row.addEventListener('click', () => {
          addSuiviSelection(kind, item);
          suiviSearchInput.value = '';
          hideSuiviResults();
        });
      }
      suiviSearchResults.appendChild(row);
    });
  }

  addGroup('Musculation', muscuMatches, 'muscu');
  addGroup('Autres sports', autresMatches, 'autre');
  suiviSearchResults.classList.remove('hidden');
}

function addSuiviSelection(kind, item) {
  const label = kind === 'muscu' ? item.nom : autreExoLabel(item);
  suiviSelection.push({ kind, id: item.id, label, unite: item.unite || null });
  renderSuiviChips();
  renderSuiviCharts();
}

function removeSuiviSelection(kind, id) {
  suiviSelection = suiviSelection.filter((s) => !(s.kind === kind && s.id === id));
  const key = `${kind}:${id}`;
  const chart = suiviChartInstances.get(key);
  if (chart) {
    chart.destroy();
    suiviChartInstances.delete(key);
  }
  document.getElementById(`suivi-card-${kind}-${id}`)?.remove();
  renderSuiviChips();
  if (suiviSelection.length === 0) suiviEmptyHint.classList.remove('hidden');
}

function renderSuiviChips() {
  suiviSelectedChips.innerHTML = '';
  suiviSelection.forEach((s) => {
    const chip = document.createElement('div');
    chip.className = 'flex items-center gap-2 border border-fonte-amber text-fonte-amber text-xs font-mono px-3 py-1.5';
    chip.innerHTML = `<span>${escapeHtml(s.label)}</span>`;
    const btnX = document.createElement('button');
    btnX.type = 'button';
    btnX.className = 'leading-none hover:opacity-70';
    btnX.textContent = '×';
    btnX.addEventListener('click', () => removeSuiviSelection(s.kind, s.id));
    chip.appendChild(btnX);
    suiviSelectedChips.appendChild(chip);
  });
}

async function renderSuiviCharts() {
  if (suiviSelection.length === 0) {
    suiviEmptyHint.classList.remove('hidden');
    return;
  }
  suiviEmptyHint.classList.add('hidden');

  for (const item of suiviSelection) {
    const key = `${item.kind}:${item.id}`;
    if (document.getElementById(`suivi-card-${item.kind}-${item.id}`)) continue; // déjà affiché

    const card = document.createElement('div');
    card.id = `suivi-card-${item.kind}-${item.id}`;
    card.className = 'bg-fonte-panel border border-fonte-border p-4';
    card.innerHTML = `
      <h3 class="font-display text-sm uppercase tracking-wide mb-3">${escapeHtml(item.label)}</h3>
      <div style="height: 260px;"><canvas></canvas></div>
      <div data-role="detail" class="mt-3 text-xs font-mono text-fonte-muted">Cliquez sur un point du graphique pour voir le détail du volume ce jour-là.</div>
    `;
    suiviChartsContainer.appendChild(card);
    const canvas = card.querySelector('canvas');

    if (item.kind === 'muscu') {
      await drawMuscuChart(canvas, item, key);
    } else {
      await drawAutreChart(canvas, item, key);
    }
  }
}

async function drawMuscuChart(canvas, item, key) {
  try {
    const { data, error } = await supabaseClient
      .from('series')
      .select('poids_kg, reps, type, ordre, seance_id, seances ( date, heure_debut )')
      .eq('exercice_id', item.id);
    if (error) throw error;

    const parDate = new Map();
    (data || []).forEach((s) => {
      const date = s.seances?.date;
      if (!date) return;
      const entry = parDate.get(date) || { max: 0, volume: 0, series: [] };
      entry.max = Math.max(entry.max, s.poids_kg || 0);
      entry.volume += (s.poids_kg || 0) * (s.reps || 0);
      entry.series.push({
        poids_kg: s.poids_kg || 0,
        reps: s.reps || 0,
        type: s.type,
        ordre: s.ordre || 0,
        seance_id: s.seance_id,
        debut: s.seances?.heure_debut || ''
      });
      parDate.set(date, entry);
    });

    const dates = Array.from(parDate.keys()).sort();
    const chargeMax = dates.map((d) => parDate.get(d).max);
    const volumes = dates.map((d) => parDate.get(d).volume);
    const detailEl = canvas.closest('[id^="suivi-card-"]').querySelector('[data-role="detail"]');

    const options = buildChartOptions('Charge max (kg)', 'Volume (kg)');
    // Clic (ou tap sur mobile) n'importe où à la hauteur d'un jour => détail de ce jour.
    options.onClick = (evt, elements) => {
      if (!elements.length) return;
      const date = dates[elements[0].index];
      showVolumeDetail(detailEl, date, parDate.get(date));
    };
    options.onHover = (evt, elements) => {
      evt.native.target.style.cursor = elements.length ? 'pointer' : 'default';
    };

    const chart = new Chart(canvas, {
      type: 'line',
      data: {
        labels: dates,
        datasets: [
          { label: 'Charge max (kg)', data: chargeMax, borderColor: '#FF7A1F', backgroundColor: '#FF7A1F', tension: 0.2, yAxisID: 'y' },
          { label: 'Volume (kg)', data: volumes, borderColor: '#4FA3C7', backgroundColor: '#4FA3C7', tension: 0.2, yAxisID: 'y1' }
        ]
      },
      options
    });
    suiviChartInstances.set(key, chart);
  } catch (err) {
    console.error('Erreur graphique musculation :', err);
  }
}

// Affiche, sous le graphique, les séries qui composent le volume d'un jour précis.
function showVolumeDetail(detailEl, dateStr, entry) {
  const fmt = (n) => Math.round(n * 100) / 100;
  const [y, m, d] = dateStr.split('-').map(Number);

  // Ordre chronologique si plusieurs séances le même jour, puis ordre des séries.
  const series = [...entry.series].sort((a, b) =>
    a.debut !== b.debut ? (a.debut < b.debut ? -1 : 1)
    : a.seance_id !== b.seance_id ? String(a.seance_id).localeCompare(String(b.seance_id))
    : a.ordre - b.ordre
  );

  let lastSeance = null;
  let n = 0;
  const lignes = series.map((s) => {
    let sep = '';
    if (lastSeance !== null && lastSeance !== s.seance_id) {
      sep = '<div class="border-t border-fonte-border my-1.5"></div>';
      n = 0;
    }
    lastSeance = s.seance_id;
    n += 1;
    const tag = s.type === 'echec' ? ' <span class="text-fonte-amber">(échec)</span>' : '';
    return `${sep}<div class="flex justify-between gap-3"><span>Série ${n}${tag} — ${fmt(s.poids_kg)} kg × ${s.reps} reps</span><span class="text-fonte-text">${fmt(s.poids_kg * s.reps)} kg</span></div>`;
  }).join('');

  detailEl.innerHTML = `
    <div class="border border-fonte-border bg-fonte-panel2 p-3">
      <p class="text-fonte-text mb-2">${formatDayTitle(new Date(y, m - 1, d))}</p>
      ${lignes}
      <div class="border-t border-fonte-border mt-2 pt-2 flex justify-between gap-3">
        <span>Volume du jour (Σ poids × reps)</span>
        <span class="text-fonte-amber">${fmt(entry.volume)} kg</span>
      </div>
      <div class="flex justify-between gap-3 mt-0.5">
        <span>Charge max</span>
        <span class="text-fonte-text">${fmt(entry.max)} kg</span>
      </div>
    </div>
  `;
}

async function drawAutreChart(canvas, item, key) {
  try {
    const { data: rows, error } = await supabaseClient
      .from('autres_sports')
      .select('duree_minutes, valeur_metrique, seance_id')
      .eq('exercice_autre_id', item.id);
    if (error) throw error;

    const seanceIds = (rows || []).map((r) => r.seance_id);
    let datesById = new Map();
    if (seanceIds.length > 0) {
      const { data: seancesRows, error: seancesError } = await supabaseClient
        .from('seances')
        .select('id, date')
        .in('id', seanceIds);
      if (seancesError) throw seancesError;
      (seancesRows || []).forEach((s) => datesById.set(s.id, s.date));
    }

    const points = (rows || [])
      .map((r) => ({ date: datesById.get(r.seance_id), valeur: r.valeur_metrique, duree: r.duree_minutes }))
      .filter((p) => p.date)
      .sort((a, b) => (a.date < b.date ? -1 : 1));

    const dates = points.map((p) => p.date);
    const valeurs = points.map((p) => p.valeur);
    const durees = points.map((p) => p.duree);

    const chart = new Chart(canvas, {
      type: 'line',
      data: {
        labels: dates,
        datasets: [
          { label: `Métrique${item.unite ? ' (' + item.unite + ')' : ''}`, data: valeurs, borderColor: '#FF7A1F', backgroundColor: '#FF7A1F', tension: 0.2, yAxisID: 'y' },
          { label: 'Durée (min)', data: durees, borderColor: '#4FA3C7', backgroundColor: '#4FA3C7', tension: 0.2, yAxisID: 'y1' }
        ]
      },
      options: buildChartOptions(`Métrique${item.unite ? ' (' + item.unite + ')' : ''}`, 'Durée (min)')
    });
    suiviChartInstances.set(key, chart);
  } catch (err) {
    console.error('Erreur graphique autre sport :', err);
  }
}

function buildChartOptions(leftLabel, rightLabel) {
  return {
    responsive: true,
    maintainAspectRatio: false,
    interaction: { mode: 'index', intersect: false },
    plugins: {
      legend: { labels: { color: '#F2F2F0', font: { family: 'IBM Plex Mono' } } }
    },
    scales: {
      x: { ticks: { color: '#7A7A80' }, grid: { color: '#28282C' } },
      y: { type: 'linear', position: 'left', title: { display: true, text: leftLabel, color: '#7A7A80' }, ticks: { color: '#7A7A80' }, grid: { color: '#28282C' } },
      y1: { type: 'linear', position: 'right', title: { display: true, text: rightLabel, color: '#7A7A80' }, ticks: { color: '#7A7A80' }, grid: { display: false } }
    }
  };
}

document.querySelector('.tab-btn[data-tab="suivi"]').addEventListener('click', () => {
  loadSuiviCatalogue();
});

// ---------------------------------------------------------
// 10. Export JSON
// ---------------------------------------------------------
const exportStatus = document.getElementById('donnees-status');

async function exportAllData() {
  exportStatus.textContent = 'Export en cours…';
  const payload = {
    exported_at: new Date().toISOString(),
    version: 1,
    tables: {}
  };

  try {
    for (const table of TABLES) {
      const { data, error } = await supabaseClient.from(table).select('*');
      if (error) throw new Error(`Table "${table}" : ${error.message}`);
      payload.tables[table] = data;
    }

    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const dateStr = new Date().toISOString().slice(0, 10);

    const link = document.createElement('a');
    link.href = url;
    link.download = `fonte-export-${dateStr}.json`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);

    const total = TABLES.reduce((sum, t) => sum + (payload.tables[t]?.length || 0), 0);
    exportStatus.textContent = `Export réussi : ${total} enregistrement(s) sur ${TABLES.length} tables.`;
  } catch (err) {
    console.error('Erreur export :', err);
    exportStatus.textContent = `Échec de l'export : ${err.message}`;
  }
}

document.getElementById('btn-export').addEventListener('click', exportAllData);

// ---------------------------------------------------------
// 11. Import JSON
// ---------------------------------------------------------
function readFileAsText(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error);
    reader.readAsText(file);
  });
}

async function importAllData(file) {
  exportStatus.textContent = 'Lecture du fichier…';
  try {
    const text = await readFileAsText(file);
    const payload = JSON.parse(text);

    if (!payload || typeof payload.tables !== 'object') {
      throw new Error('Format de fichier invalide : clé "tables" manquante.');
    }

    exportStatus.textContent = 'Import en cours…';
    let totalUpserted = 0;

    // On respecte l'ordre de dépendance (exercices/fetiches avant seances,
    // seances avant series/autres_sports) pour que les clés étrangères existent déjà.
    for (const table of TABLES) {
      const rows = payload.tables[table];
      if (!Array.isArray(rows) || rows.length === 0) continue;

      const { error } = await supabaseClient.from(table).upsert(rows, { onConflict: 'id' });
      if (error) throw new Error(`Table "${table}" : ${error.message}`);
      totalUpserted += rows.length;
    }

    exportStatus.textContent = `Import réussi : ${totalUpserted} enregistrement(s) restauré(s)/mis à jour.`;
  } catch (err) {
    console.error('Erreur import :', err);
    exportStatus.textContent = `Échec de l'import : ${err.message}`;
  }
}

document.getElementById('input-import').addEventListener('change', (event) => {
  const file = event.target.files[0];
  if (file) importAllData(file);
  event.target.value = ''; // permet de réimporter le même fichier deux fois de suite si besoin
});

// ---------------------------------------------------------
// 12. Bibliothèque d'exercices (édition & suppression globales)
// ---------------------------------------------------------
const libMuscuList = document.getElementById('lib-muscu-list');
const libAutreList = document.getElementById('lib-autre-list');
const libStatus = document.getElementById('lib-status');
const libViewButtons = document.querySelectorAll('.lib-view-btn');

libViewButtons.forEach((btn) => {
  btn.addEventListener('click', () => {
    libViewButtons.forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    const target = btn.dataset.libView;
    libMuscuList.classList.toggle('hidden', target !== 'muscu');
    libAutreList.classList.toggle('hidden', target !== 'autre');
  });
});
libViewButtons[0]?.classList.add('active');

function friendlyDeleteError(err, fallback) {
  if (err.code === '23503') {
    return 'Impossible de supprimer : cet exercice a déjà des séances enregistrées dans son historique. Vous pouvez le renommer ou changer son unité, mais pas le supprimer tant que cet historique existe.';
  }
  if (err.code === '23505') {
    return 'Un exercice porte déjà ce nom : choisissez-en un autre.';
  }
  return fallback;
}

// --- Musculation ---
async function loadLibMuscuList() {
  libMuscuList.innerHTML = '<p class="text-xs font-mono text-fonte-muted">Chargement…</p>';
  try {
    const { data, error } = await supabaseClient.from('exercices').select('*').order('nom');
    if (error) throw error;
    renderLibMuscuList(data || []);
  } catch (err) {
    console.error('Erreur chargement bibliothèque musculation :', err);
    libMuscuList.innerHTML = '<p class="text-xs font-mono text-fonte-muted">Erreur de chargement.</p>';
  }
}

function renderLibMuscuList(rows) {
  libMuscuList.innerHTML = '';
  if (rows.length === 0) {
    libMuscuList.innerHTML = '<p class="text-xs font-mono text-fonte-muted">Aucun exercice.</p>';
    return;
  }

  rows.forEach((exo) => {
    const row = document.createElement('div');
    row.className = 'flex items-center gap-2 bg-fonte-panel2 border border-fonte-border px-3 py-2';

    const nomInput = document.createElement('input');
    nomInput.type = 'text';
    nomInput.value = exo.nom;
    nomInput.className = 'flex-1 min-w-0 bg-transparent text-sm focus:outline-none border-b border-transparent focus:border-fonte-amber';
    row.appendChild(nomInput);

    const uniteSelect = document.createElement('select');
    uniteSelect.className = 'bg-fonte-panel border border-fonte-border text-xs font-mono px-2 py-1 focus:outline-none focus:border-fonte-amber';
    uniteSelect.innerHTML = `
      <option value="total">Total</option>
      <option value="par_cote">Par côté</option>
    `;
    uniteSelect.value = exo.unite_charge;
    row.appendChild(uniteSelect);

    const btnSave = document.createElement('button');
    btnSave.type = 'button';
    btnSave.className = 'font-mono text-xs px-2.5 py-1.5 border border-fonte-border hover:border-fonte-amber transition-colors shrink-0';
    btnSave.textContent = 'Enregistrer';
    btnSave.addEventListener('click', async () => {
      const nom = nomInput.value.trim();
      if (!nom) {
        libStatus.textContent = 'Le nom ne peut pas être vide.';
        return;
      }
      libStatus.textContent = 'Enregistrement…';
      try {
        const { data, error } = await supabaseClient
          .from('exercices')
          .update({ nom, unite_charge: uniteSelect.value })
          .eq('id', exo.id)
          .select()
          .single();
        if (error) throw error;
        exercicesLookup.set(exo.id, data);
        libStatus.textContent = `« ${nom} » mis à jour.`;
      } catch (err) {
        console.error('Erreur mise à jour exercice :', err);
        libStatus.textContent = friendlyDeleteError(err, "Échec de la mise à jour (voir console).");
      }
    });
    row.appendChild(btnSave);

    const btnDelete = document.createElement('button');
    btnDelete.type = 'button';
    btnDelete.className = 'font-mono text-xs px-2.5 py-1.5 border border-fonte-border text-fonte-muted hover:text-fonte-amber hover:border-fonte-amber transition-colors shrink-0';
    btnDelete.textContent = 'Supprimer';
    btnDelete.addEventListener('click', async () => {
      if (!window.confirm(`Supprimer définitivement « ${exo.nom} » de la bibliothèque ?`)) return;
      libStatus.textContent = 'Suppression…';
      try {
        const { error } = await supabaseClient.from('exercices').delete().eq('id', exo.id);
        if (error) throw error;
        exercicesLookup.delete(exo.id);
        libStatus.textContent = `« ${exo.nom} » supprimé.`;
        loadLibMuscuList();
        return;
      } catch (err) {
        if (err.code !== '23503') {
          console.error('Erreur suppression exercice :', err);
          libStatus.textContent = friendlyDeleteError(err, 'Échec de la suppression (voir console).');
          return;
        }
      }

      // Bloqué par l'historique : on propose une suppression forcée (exercice de test, etc.),
      // avec un second avertissement explicite car c'est irréversible.
      const forceIt = window.confirm(
        `« ${exo.nom} » a des séries enregistrées dans son historique.\n\n` +
        `Supprimer aussi TOUTES ces séries pour pouvoir supprimer l'exercice ? Cette action est irréversible et effacera cette partie de votre historique de séances.`
      );
      if (!forceIt) {
        libStatus.textContent = 'Suppression annulée.';
        return;
      }

      libStatus.textContent = 'Suppression de l\'historique puis de l\'exercice…';
      try {
        const { error: seriesError } = await supabaseClient.from('series').delete().eq('exercice_id', exo.id);
        if (seriesError) throw seriesError;
        const { error: exoError } = await supabaseClient.from('exercices').delete().eq('id', exo.id);
        if (exoError) throw exoError;
        exercicesLookup.delete(exo.id);
        libStatus.textContent = `« ${exo.nom} » et son historique de séries ont été supprimés.`;
        loadLibMuscuList();
        renderCalendar();
        renderDaySummary();
      } catch (err) {
        console.error('Erreur suppression forcée de l\'exercice :', err);
        libStatus.textContent = 'Échec de la suppression forcée (voir console).';
      }
    });
    row.appendChild(btnDelete);

    libMuscuList.appendChild(row);
  });
}

// --- Autres sports ---
async function loadLibAutreList() {
  libAutreList.innerHTML = '<p class="text-xs font-mono text-fonte-muted">Chargement…</p>';
  try {
    const { data, error } = await supabaseClient.from('exercices_autres').select('*').order('sport').order('nom');
    if (error) throw error;
    renderLibAutreList(data || []);
  } catch (err) {
    console.error('Erreur chargement bibliothèque autres sports :', err);
    libAutreList.innerHTML = '<p class="text-xs font-mono text-fonte-muted">Erreur de chargement.</p>';
  }
}

function renderLibAutreList(rows) {
  libAutreList.innerHTML = '';
  if (rows.length === 0) {
    libAutreList.innerHTML = '<p class="text-xs font-mono text-fonte-muted">Aucun exercice.</p>';
    return;
  }

  rows.forEach((exo) => {
    const row = document.createElement('div');
    row.className = 'flex items-center gap-2 bg-fonte-panel2 border border-fonte-border px-3 py-2 flex-wrap';

    const sportInput = document.createElement('input');
    sportInput.type = 'text';
    sportInput.value = exo.sport;
    sportInput.placeholder = 'Sport';
    sportInput.className = 'flex-1 min-w-[6rem] bg-transparent text-sm focus:outline-none border-b border-transparent focus:border-fonte-amber';
    row.appendChild(sportInput);

    const nomInput = document.createElement('input');
    nomInput.type = 'text';
    nomInput.value = exo.nom;
    nomInput.placeholder = 'Exercice';
    nomInput.className = 'flex-1 min-w-[6rem] bg-transparent text-sm focus:outline-none border-b border-transparent focus:border-fonte-amber';
    row.appendChild(nomInput);

    const uniteInput = document.createElement('input');
    uniteInput.type = 'text';
    uniteInput.value = exo.unite || '';
    uniteInput.placeholder = 'Unité';
    uniteInput.className = 'w-20 bg-transparent text-xs font-mono focus:outline-none border-b border-transparent focus:border-fonte-amber';
    row.appendChild(uniteInput);

    const btnSave = document.createElement('button');
    btnSave.type = 'button';
    btnSave.className = 'font-mono text-xs px-2.5 py-1.5 border border-fonte-border hover:border-fonte-amber transition-colors shrink-0';
    btnSave.textContent = 'Enregistrer';
    btnSave.addEventListener('click', async () => {
      const sport = sportInput.value.trim();
      const nom = nomInput.value.trim();
      if (!sport || !nom) {
        libStatus.textContent = 'Le sport et le nom sont obligatoires.';
        return;
      }
      libStatus.textContent = 'Enregistrement…';
      try {
        const { data, error } = await supabaseClient
          .from('exercices_autres')
          .update({ sport, nom, unite: uniteInput.value.trim() || null })
          .eq('id', exo.id)
          .select()
          .single();
        if (error) throw error;
        exercicesAutresLookup.set(exo.id, data);
        libStatus.textContent = `« ${sport} — ${nom} » mis à jour.`;
      } catch (err) {
        console.error('Erreur mise à jour exercice (autre sport) :', err);
        libStatus.textContent = friendlyDeleteError(err, "Échec de la mise à jour (voir console).");
      }
    });
    row.appendChild(btnSave);

    const btnDelete = document.createElement('button');
    btnDelete.type = 'button';
    btnDelete.className = 'font-mono text-xs px-2.5 py-1.5 border border-fonte-border text-fonte-muted hover:text-fonte-amber hover:border-fonte-amber transition-colors shrink-0';
    btnDelete.textContent = 'Supprimer';
    btnDelete.addEventListener('click', async () => {
      if (!window.confirm(`Supprimer définitivement « ${exo.sport} — ${exo.nom} » de la bibliothèque ? Les entrées déjà enregistrées avec cet exercice seront conservées mais afficheront "exercice supprimé".`)) return;
      libStatus.textContent = 'Suppression…';
      try {
        const { error } = await supabaseClient.from('exercices_autres').delete().eq('id', exo.id);
        if (error) throw error;
        exercicesAutresLookup.delete(exo.id);
        libStatus.textContent = `« ${exo.sport} — ${exo.nom} » supprimé.`;
        loadLibAutreList();
      } catch (err) {
        console.error('Erreur suppression exercice (autre sport) :', err);
        libStatus.textContent = friendlyDeleteError(err, 'Échec de la suppression (voir console).');
      }
    });
    row.appendChild(btnDelete);

    libAutreList.appendChild(row);
  });
}

// ---------------------------------------------------------
// 13. Cibles de reps nommées (ex : "Pyramide" = 8/10-8/10-10/12)
// ---------------------------------------------------------
// Une cible = un nom + un motif écrit avec des tirets, un élément par série
// ("8-8-8", "8/10-8/10-10/12"). Elle se choisit par exercice et par séance, et
// est enregistrée comme copie figée sur les séries : modifier ou supprimer la
// cible dans la bibliothèque ne change donc jamais l'historique.
let ciblesCache = [];

const libCiblesList = document.getElementById('lib-cibles-list');
const ciblesStatus = document.getElementById('cibles-status');

function parseCibleMotif(motif) {
  if (!motif) return [];
  return motif.split(/\s*[-–—]\s*/).map((p) => p.trim()).filter(Boolean);
}

// Cible de la série n° index. Un motif d'un seul élément vaut pour toutes les séries.
function targetForSerie(parts, index) {
  if (parts.length === 0) return null;
  if (parts.length === 1) return parts[0];
  return parts[index] || null;
}

function cibleErrorMessage(err, fallback) {
  return err.code === '23505' ? 'Une cible porte déjà ce nom : choisissez-en un autre.' : fallback;
}

async function loadCiblesCache() {
  try {
    const { data, error } = await supabaseClient.from('cibles_reps').select('*').order('nom');
    if (error) throw error;
    ciblesCache = data || [];
  } catch (err) {
    console.error('Erreur chargement des cibles de reps :', err);
    ciblesCache = [];
  }
  renderLibCiblesList();
  if (currentSeance) renderExercicesList();
}

async function insertCible(nom, motif) {
  const { data, error } = await supabaseClient.from('cibles_reps').insert({ nom, motif }).select().single();
  if (error) throw error;
  ciblesCache.push(data);
  ciblesCache.sort((a, b) => a.nom.localeCompare(b.nom));
  return data;
}

// --- Ligne "Cible" d'un exercice dans la séance ---
// onChange : appelé après un changement de cible (par défaut : rafraîchir la séance + brouillon).
// boxClass : marges du conteneur (la modale fétiche utilise des marges plus serrées).
function buildCibleRow(exo, onChange, boxClass) {
  const notify = onChange || (() => { renderExercicesList(); scheduleDraftSave(); });
  const box = document.createElement('div');
  box.className = boxClass || 'mb-3';

  const line = document.createElement('div');
  line.className = 'flex items-center gap-2 flex-wrap';

  const label = document.createElement('span');
  label.className = 'text-xs font-mono text-fonte-muted';
  label.textContent = 'Cible';
  line.appendChild(label);

  const select = document.createElement('select');
  select.className = 'bg-fonte-panel2 border border-fonte-border text-xs font-mono px-2 py-1.5 focus:outline-none focus:border-fonte-amber max-w-[11rem]';

  const addOption = (value, text) => {
    const opt = document.createElement('option');
    opt.value = value;
    opt.textContent = text;
    select.appendChild(opt);
  };
  addOption('', 'Aucune');
  ciblesCache.forEach((c) => addOption(c.id, c.nom));

  const match = ciblesCache.find((c) => c.nom === exo.cible_nom && c.motif === exo.cible_motif);
  if (exo.cible_nom && !match) addOption('__keep__', `${exo.cible_nom} (enregistrée)`);
  addOption('__new__', '+ Nouvelle cible…');
  select.value = exo.cible_nom ? (match ? match.id : '__keep__') : '';
  const currentValue = select.value;
  line.appendChild(select);

  const motifText = document.createElement('span');
  motifText.className = 'text-xs font-mono text-fonte-text';
  motifText.textContent = exo.cible_motif || '';
  line.appendChild(motifText);
  box.appendChild(line);

  // Mini-formulaire de création à la volée
  const form = document.createElement('div');
  form.className = 'hidden mt-2 bg-fonte-panel2 border border-fonte-border p-3';
  form.innerHTML = `
    <p class="text-xs font-mono text-fonte-muted mb-2">Un élément par série, séparés par des tirets : 8-8-8 ou 8/10-8/10-10/12</p>
    <div class="grid grid-cols-2 gap-2 mb-2">
      <input type="text" data-role="nom" placeholder="Nom (ex : Pyramide)"
        class="bg-fonte-panel border border-fonte-border text-xs px-2 py-1.5 focus:outline-none focus:border-fonte-amber" />
      <input type="text" data-role="motif" placeholder="Motif (ex : 8/10-8/10-10/12)"
        class="bg-fonte-panel border border-fonte-border text-xs font-mono px-2 py-1.5 focus:outline-none focus:border-fonte-amber" />
    </div>
    <div class="flex items-center gap-2">
      <button type="button" data-role="create"
        class="font-display uppercase tracking-wide text-xs px-3 py-1.5 bg-fonte-amber text-fonte-bg font-medium hover:bg-fonte-amberDark transition-colors">Créer et appliquer</button>
      <button type="button" data-role="cancel"
        class="font-mono text-xs px-3 py-1.5 border border-fonte-border hover:border-fonte-amber transition-colors">Annuler</button>
      <span data-role="status" class="text-xs font-mono text-fonte-muted"></span>
    </div>
  `;
  box.appendChild(form);

  const status = form.querySelector('[data-role="status"]');

  select.addEventListener('change', () => {
    const v = select.value;
    if (v === '__new__') {
      select.value = currentValue;
      form.classList.remove('hidden');
      form.querySelector('[data-role="nom"]').focus();
      return;
    }
    if (v === '__keep__') return;
    if (v === '') {
      exo.cible_nom = null;
      exo.cible_motif = null;
    } else {
      const c = ciblesCache.find((x) => x.id === v);
      if (!c) return;
      exo.cible_nom = c.nom;
      exo.cible_motif = c.motif;
    }
    notify();
  });

  form.querySelector('[data-role="cancel"]').addEventListener('click', () => form.classList.add('hidden'));
  form.querySelector('[data-role="create"]').addEventListener('click', async () => {
    const nom = form.querySelector('[data-role="nom"]').value.trim();
    const motif = form.querySelector('[data-role="motif"]').value.trim();
    if (!nom || !motif) {
      status.textContent = 'Nom et motif obligatoires.';
      return;
    }
    status.textContent = 'Création…';
    try {
      const created = await insertCible(nom, motif);
      exo.cible_nom = created.nom;
      exo.cible_motif = created.motif;
      notify();
    } catch (err) {
      console.error('Erreur création cible :', err);
      status.textContent = cibleErrorMessage(err, 'Échec de la création (voir console).');
    }
  });

  return box;
}

// --- Gestion de la bibliothèque (paramètres) ---
function renderLibCiblesList() {
  libCiblesList.innerHTML = '';
  if (ciblesCache.length === 0) {
    libCiblesList.innerHTML = '<p class="text-xs font-mono text-fonte-muted">Aucune cible pour l\'instant.</p>';
    return;
  }

  ciblesCache.forEach((c) => {
    const row = document.createElement('div');
    row.className = 'flex items-center gap-2 bg-fonte-panel2 border border-fonte-border px-3 py-2 flex-wrap';

    const nomInput = document.createElement('input');
    nomInput.type = 'text';
    nomInput.value = c.nom;
    nomInput.placeholder = 'Nom';
    nomInput.className = 'flex-1 min-w-[6rem] bg-transparent text-sm focus:outline-none border-b border-transparent focus:border-fonte-amber';
    row.appendChild(nomInput);

    const motifInput = document.createElement('input');
    motifInput.type = 'text';
    motifInput.value = c.motif;
    motifInput.placeholder = 'Motif';
    motifInput.className = 'flex-1 min-w-[7rem] bg-transparent text-xs font-mono focus:outline-none border-b border-transparent focus:border-fonte-amber';
    row.appendChild(motifInput);

    const btnSave = document.createElement('button');
    btnSave.type = 'button';
    btnSave.className = 'font-mono text-xs px-2.5 py-1.5 border border-fonte-border hover:border-fonte-amber transition-colors shrink-0';
    btnSave.textContent = 'Enregistrer';
    btnSave.addEventListener('click', async () => {
      const nom = nomInput.value.trim();
      const motif = motifInput.value.trim();
      if (!nom || !motif) {
        ciblesStatus.textContent = 'Le nom et le motif sont obligatoires.';
        return;
      }
      ciblesStatus.textContent = 'Enregistrement…';
      try {
        const { error } = await supabaseClient.from('cibles_reps').update({ nom, motif }).eq('id', c.id);
        if (error) throw error;
        ciblesStatus.textContent = `« ${nom} » mise à jour (les séances passées gardent l'ancienne valeur).`;
        loadCiblesCache();
      } catch (err) {
        console.error('Erreur mise à jour cible :', err);
        ciblesStatus.textContent = cibleErrorMessage(err, 'Échec de la mise à jour (voir console).');
      }
    });
    row.appendChild(btnSave);

    const btnDelete = document.createElement('button');
    btnDelete.type = 'button';
    btnDelete.className = 'font-mono text-xs px-2.5 py-1.5 border border-fonte-border text-fonte-muted hover:text-fonte-amber hover:border-fonte-amber transition-colors shrink-0';
    btnDelete.textContent = 'Supprimer';
    btnDelete.addEventListener('click', async () => {
      if (!window.confirm(`Supprimer la cible « ${c.nom} » ? Les séances déjà enregistrées gardent leur cible.`)) return;
      try {
        const { error } = await supabaseClient.from('cibles_reps').delete().eq('id', c.id);
        if (error) throw error;
        ciblesStatus.textContent = `« ${c.nom} » supprimée.`;
        loadCiblesCache();
      } catch (err) {
        console.error('Erreur suppression cible :', err);
        ciblesStatus.textContent = 'Échec de la suppression (voir console).';
      }
    });
    row.appendChild(btnDelete);

    libCiblesList.appendChild(row);
  });
}

document.getElementById('btn-add-cible').addEventListener('click', async () => {
  const nomInput = document.getElementById('cible-new-nom');
  const motifInput = document.getElementById('cible-new-motif');
  const nom = nomInput.value.trim();
  const motif = motifInput.value.trim();
  if (!nom || !motif) {
    ciblesStatus.textContent = 'Le nom et le motif sont obligatoires.';
    return;
  }
  ciblesStatus.textContent = 'Création…';
  try {
    await insertCible(nom, motif);
    nomInput.value = '';
    motifInput.value = '';
    ciblesStatus.textContent = `« ${nom} » créée.`;
    renderLibCiblesList();
    if (currentSeance) renderExercicesList();
  } catch (err) {
    console.error('Erreur création cible :', err);
    ciblesStatus.textContent = cibleErrorMessage(err, 'Échec de la création (voir console).');
  }
});

// Chargement initial (pour que les sélecteurs de cible soient prêts).
loadCiblesCache();
