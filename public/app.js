// Time Capsule front end: Leaflet map + approved places + then/now sliders + easy upload.
// Uploads go to a review queue; they do NOT appear until the admin approves them.
const map = L.map('map').setView([39.5, -98.35], 4);
L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
  maxZoom: 19,
  attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
}).addTo(map);

const markers = {};
const cardsEl = document.getElementById('cards');
const listTitle = document.getElementById('listTitle');
const searchInput = document.getElementById('searchInput');
const searchNote = document.getElementById('searchNote');
const backBtn = document.getElementById('backBtn');
let currentFilter = '';
const countedTowns = new Set();
function countView(town, state) { fetch('/api/views', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(town ? { town: town, state: state || '' } : {}) }).catch(() => {}); }

// ---- local advertising banner ----
let ads = [];
let currentList = [];
let currentAdTown = '';
let currentAdState = '';
let initialAdShown = false;
let adRotationTimer = null;

function showAdFor(town, state) {
  currentAdTown = town || '';
  currentAdState = state || '';
  if (adRotationTimer) {
    clearInterval(adRotationTimer);
    adRotationTimer = null;
  }
  const img = document.getElementById('adImage');
  const link = document.getElementById('adLink');
  if (!img || !link) return;
  const wantedTown = String(town || '').trim().toLowerCase();
  const wantedState = String(state || '').trim().toLowerCase();
  const matchingAds = wantedTown ? ads.filter(a => String(a.town || '').trim().toLowerCase() === wantedTown && (!wantedState || String(a.state || '').trim().toLowerCase() === wantedState)) : [];
  let adIndex = 0;
  const displayAd = () => {
    const ad = matchingAds[adIndex];
    if (ad) {
      img.src = ad.image;
      img.alt = ad.alt || '';
      link.href = ad.link;
    } else {
      img.src = 'ad-placeholder.svg';
      img.alt = 'Your business here — advertise on Time Capsule USA';
      link.href = 'mailto:carlblosser72@gmail.com?subject=Advertising%20on%20Time%20Capsule%20USA';
    }
  };
  displayAd();
  if (matchingAds.length > 1) {
    adRotationTimer = setInterval(() => {
      adIndex = (adIndex + 1) % matchingAds.length;
      displayAd();
    }, 8000);
  }
}

async function loadAds() {
  try {
    const res = await fetch('ads.json');
    const data = await res.json();
    ads = Array.isArray(data) ? data : [];
  } catch {
    ads = [];
  }
  if (currentAdTown) showAdFor(currentAdTown, currentAdState);
}
loadAds();

cardsEl.addEventListener('click', e => {
  const card = e.target.closest ? e.target.closest('.card') : null;
  if (!card) return;
  const place = currentList.find(c => 'card-' + c.id === card.id);
  if (place) showAdFor(place.town, place.state);
});

function esc(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function cardHtml(c) {
  const slider = c.newPhoto
    ? `<div class="ba" style="--pos:50%">
         <img src="${esc(c.oldPhoto)}" alt="Old photo of ${esc(c.title)}" loading="lazy">
         <img class="ba-new" src="${esc(c.newPhoto)}" alt="Current photo of ${esc(c.title)}" loading="lazy">
         <span class="tag old">THEN ${esc(c.oldYear || '')}</span>
         <span class="tag new">NOW ${esc(c.newYear || '')}</span>
         <input type="range" min="0" max="100" value="50" aria-label="Drag to compare old and new photos" oninput="this.parentElement.style.setProperty('--pos', this.value + '%')">
       </div>`
    : `<div class="ba"><img src="${esc(c.oldPhoto)}" alt="Old photo of ${esc(c.title)}" loading="lazy">
         <span class="tag old">${esc(c.oldYear || 'THEN')}</span>
         <span class="single-note">Old photo only — no current photo yet</span></div>`;
  const credit = c.creditOld && c.creditOld === c.creditNew
    ? `Photos: ${esc(c.creditOld)}`
    : [c.creditOld ? `Then: ${esc(c.creditOld)}` : '', c.creditNew ? `Now: ${esc(c.creditNew)}` : ''].filter(Boolean).join(' · ');
  return `<article class="card" id="card-${c.id}">
    <h3>${esc(c.title)}</h3>
    <div class="place">${esc([c.street, c.town, c.state].filter(Boolean).join(', '))}</div>
    ${slider}
    ${c.story ? `<p class="story">${esc(c.story)}</p>` : ''}
    <div class="credits">${credit}</div>
  </article>`;
}

function render(list) {
  currentList = currentFilter ? list : [];
  if (currentFilter) showAdFor(list[0] && list[0].town, list[0] && list[0].state);
  if (!currentFilter) { cardsEl.innerHTML = '<p class="empty">Search a town above, or tap a map pin, to see its then-and-now photos.</p>'; } else if (!list.length) {
    cardsEl.innerHTML = currentFilter
      ? '<p class="empty">No places match that search yet. Try a different town or building name — or be the first to add one with the <strong>+ Add your photos</strong> button above.</p>'
      : '<p class="empty">No places here yet — this time capsule is brand new. Be the first: tap <strong>+ Add your photos</strong> above and share an old photo of a place that\'s gone or changed.</p>';
  } else {
    cardsEl.innerHTML = list.map(cardHtml).join('');
  }
  Object.values(markers).forEach(m => map.removeLayer(m));
  for (const c of list) {
    if (!isFinite(c.lat) || !isFinite(c.lon)) continue;
    const m = L.marker([c.lat, c.lon]).addTo(map)
      .bindPopup(`<strong>${esc(c.title)}</strong><br>${esc([c.town, c.state].filter(Boolean).join(', '))}`);
    m.on('click', async () => {
      showAdFor(c.town, c.state);
      currentFilter = [c.town, c.state].filter(Boolean).join(' ');
      searchInput.value = currentFilter;
      searchNote.textContent = '';
      await loadCapsules();
      const el = document.getElementById('card-' + c.id);
      if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    });
    markers[c.id] = m;
  }
}

async function loadCapsules() {
  const res = await fetch('/api/capsules' + (currentFilter ? '?q=' + encodeURIComponent(currentFilter) : ''));
  const list = await res.json();
  backBtn.hidden = !currentFilter;
  if (currentFilter && list.length && list.every(c => c.town === list[0].town && c.state === list[0].state)) {
    listTitle.textContent = `${list[0].town}, ${list[0].state} (${list.length} place${list.length === 1 ? '' : 's'})`;
  } else {
    listTitle.textContent = currentFilter ? `Places matching “${currentFilter}” (${list.length})` : 'Find a town';
  }
  render(list);
if (currentFilter && list.length && list.every(c => c.town === list[0].town && c.state === list[0].state)) { const key = list[0].town + '|' + (list[0].state || ''); if (!countedTowns.has(key)) { countedTowns.add(key); countView(list[0].town, list[0].state); } }
  if (!initialAdShown) {
    initialAdShown = true;
    const counts = {};
    let best = null;
    for (const c of list) {
      if (!c.town) continue;
      const key = c.town.toLowerCase() + '|' + String(c.state || '').toLowerCase();
      counts[key] = (counts[key] || 0) + 1;
      if (!best || counts[key] > counts[best.key]) best = { key: key, town: c.town, state: c.state };
    }
    if (best) showAdFor(best.town, best.state);
  }
}

async function doSearch() {
  const q = searchInput.value.trim();
  if (!q) { currentFilter = ''; searchNote.textContent = ''; await loadCapsules(); return; }
  searchNote.textContent = 'Searching…';
  try {
    const res = await fetch('/api/geocode?q=' + encodeURIComponent(q));
    const hit = await res.json();
    if (hit && isFinite(hit.lat)) {
      map.flyTo([hit.lat, hit.lon], 13, { duration: 1.2 });
      searchNote.textContent = 'Found: ' + hit.displayName.split(',').slice(0, 3).join(',');
    } else {
      searchNote.textContent = 'Place not found on the map — showing text matches only.';
    }
  } catch (e) { searchNote.textContent = 'Map search failed — showing text matches only.'; }
  currentFilter = q;
  await loadCapsules();
  document.querySelector('.list-head').scrollIntoView({ behavior: 'smooth' });
}

document.getElementById('searchBtn').addEventListener('click', doSearch);
searchInput.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); doSearch(); } });
document.getElementById('resetBtn').addEventListener('click', async () => {
  searchInput.value = ''; currentFilter = ''; searchNote.textContent = ''; await loadCapsules();
  map.flyTo([39.5, -98.35], 4, { duration: 1 });
});
backBtn.addEventListener('click', async () => {
  searchInput.value = ''; currentFilter = ''; searchNote.textContent = ''; await loadCapsules();
  map.flyTo([39.5, -98.35], 4, { duration: 1 });
  document.querySelector('.searchbar').scrollIntoView({ behavior: 'smooth' });
  searchInput.focus();
});

// ---- upload form ----
const formSection = document.getElementById('formSection');
const form = document.getElementById('capsuleForm');
const formMsg = document.getElementById('formMsg');
const submitBtn = document.getElementById('submitBtn');

function wirePreview(inputName, imgId) {
  const input = form.elements[inputName];
  const img = document.getElementById(imgId);
  input.addEventListener('change', () => {
    if (input.files && input.files[0]) {
      img.src = URL.createObjectURL(input.files[0]);
      img.hidden = false;
    } else {
      img.hidden = true;
      img.removeAttribute('src');
    }
  });
}
wirePreview('oldPhoto', 'oldPreview');
wirePreview('newPhoto', 'newPreview');

function resetForm() {
  form.reset();
  form.elements.state.value = 'PA';
  document.getElementById('oldPreview').hidden = true;
  document.getElementById('newPreview').hidden = true;
}

document.getElementById('addBtn').addEventListener('click', () => {
  resetForm();
  formMsg.textContent = '';
  formMsg.className = 'form-msg';
  formSection.hidden = false;
  formSection.scrollIntoView({ behavior: 'smooth' });
});
document.getElementById('cancelBtn').addEventListener('click', () => {
  resetForm();
  formSection.hidden = true;
});

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  formMsg.textContent = 'Sending your photos…';
  formMsg.className = 'form-msg';
  submitBtn.disabled = true;
  try {
    const res = await fetch('/api/capsules', { method: 'POST', body: new FormData(form) });
    const data = await res.json();
    if (!res.ok) {
      formMsg.textContent = 'Error: ' + (data.error || 'could not send. Please try again.');
      formMsg.className = 'form-msg error';
      return;
    }
    resetForm();
    formMsg.textContent = 'Thanks! Your photos were sent for review and will appear once approved.';
    formMsg.className = 'form-msg ok';
    formSection.scrollIntoView({ behavior: 'smooth', block: 'center' });
  } catch (err) {
    formMsg.textContent = 'Error: ' + err.message;
    formMsg.className = 'form-msg error';
  } finally {
    submitBtn.disabled = false;
  }
});

countView(); loadCapsules();
