// Time Capsule front end: Leaflet map + capsule list + then/now sliders + add/edit/delete.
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
let allCapsules = [];
let currentFilter = '';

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
  const credits = [
    c.creditOld ? `Then: ${esc(c.creditOld)}` : '',
    c.creditNew ? `Now: ${esc(c.creditNew)}` : '',
    c.sourceUrl ? `<a href="${esc(c.sourceUrl)}" target="_blank" rel="noopener">Source</a>` : ''
  ].filter(Boolean).join(' · ');
  const actions = c.seed ? '' : `<div class="actions">
      <button class="small" onclick="startEdit('${c.id}')">Edit</button>
      <button class="small danger" onclick="deleteCapsule('${c.id}')">Delete</button>
    </div>`;
  return `<article class="card" id="card-${c.id}">
    <h3>${esc(c.title)}</h3>
    <div class="place">${esc([c.street, c.town, c.state].filter(Boolean).join(', '))}</div>
    ${slider}
    <p class="story">${esc(c.story || '')}</p>
    <div class="credits">${credits}</div>
    ${actions}
  </article>`;
}

function render(list) {
  cardsEl.innerHTML = list.map(cardHtml).join('') ||
    '<p>No places match yet — try a different search, or add the first one.</p>';
  Object.values(markers).forEach(m => map.removeLayer(m));
  for (const c of list) {
    if (!isFinite(c.lat) || !isFinite(c.lon)) continue;
    const m = L.marker([c.lat, c.lon]).addTo(map)
      .bindPopup(`<strong>${esc(c.title)}</strong><br>${esc([c.town, c.state].filter(Boolean).join(', '))}`);
    m.on('click', () => {
      const el = document.getElementById('card-' + c.id);
      if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    });
    markers[c.id] = m;
  }
}

async function loadCapsules() {
  const res = await fetch('/api/capsules' + (currentFilter ? '?q=' + encodeURIComponent(currentFilter) : ''));
  allCapsules = await res.json();
  listTitle.textContent = currentFilter ? `Places matching “${currentFilter}” (${allCapsules.length})` : `All places (${allCapsules.length})`;
  render(allCapsules);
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
}

document.getElementById('searchBtn').addEventListener('click', doSearch);
searchInput.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); doSearch(); } });
document.getElementById('resetBtn').addEventListener('click', async () => {
  searchInput.value = ''; currentFilter = ''; searchNote.textContent = ''; await loadCapsules();
  map.flyTo([39.5, -98.35], 4, { duration: 1 });
});

// ---- add / edit form ----
const formSection = document.getElementById('formSection');
const form = document.getElementById('capsuleForm');
const formMsg = document.getElementById('formMsg');
document.getElementById('addBtn').addEventListener('click', () => {
  form.reset();
  document.getElementById('editId').value = '';
  document.getElementById('formTitle').textContent = 'Add a place';
  document.getElementById('submitBtn').textContent = 'Save to the Time Capsule';
  form.querySelector('[name="oldPhoto"]').required = true;
  formMsg.textContent = '';
  formSection.hidden = false;
  formSection.scrollIntoView({ behavior: 'smooth' });
});
document.getElementById('cancelEdit').addEventListener('click', () => {
  form.reset(); formSection.hidden = true;
});

window.startEdit = function (id) {
  const c = allCapsules.find(x => x.id === id);
  if (!c) return;
  form.reset();
  document.getElementById('editId').value = id;
  document.getElementById('formTitle').textContent = 'Edit: ' + c.title;
  document.getElementById('submitBtn').textContent = 'Save changes';
  form.querySelector('[name="oldPhoto"]').required = false;
  for (const f of ['title', 'street', 'town', 'state', 'oldYear', 'newYear', 'story', 'creditOld', 'creditNew', 'sourceUrl']) {
    if (form.elements[f]) form.elements[f].value = c[f] || '';
  }
  formMsg.textContent = 'Leave the photo fields empty to keep the current photos.';
  formMsg.className = 'form-msg';
  formSection.hidden = false;
  formSection.scrollIntoView({ behavior: 'smooth' });
};

window.deleteCapsule = async function (id) {
  const c = allCapsules.find(x => x.id === id);
  if (!c || !confirm(`Delete “${c.title}”? This cannot be undone.`)) return;
  const res = await fetch('/api/capsules/' + encodeURIComponent(id), { method: 'DELETE' });
  if (!res.ok) { alert('Could not delete: ' + (await res.json()).error); return; }
  await loadCapsules();
};

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  formMsg.textContent = 'Saving…';
  formMsg.className = 'form-msg';
  const id = document.getElementById('editId').value;
  const body = new FormData(form);
  const url = id ? '/api/capsules/' + encodeURIComponent(id) : '/api/capsules';
  const method = id ? 'PUT' : 'POST';
  try {
    const res = await fetch(url, { method, body });
    const data = await res.json();
    if (!res.ok) { formMsg.textContent = 'Error: ' + (data.error || 'could not save'); formMsg.className = 'form-msg error'; return; }
    formMsg.textContent = 'Saved! Your place is on the map.';
    formMsg.className = 'form-msg ok';
    form.reset();
    formSection.hidden = true;
    currentFilter = '';
    await loadCapsules();
    if (data.lat && data.lon) map.flyTo([data.lat, data.lon], 12, { duration: 1 });
    const el = document.getElementById('card-' + data.id);
    if (el) setTimeout(() => el.scrollIntoView({ behavior: 'smooth', block: 'center' }), 300);
  } catch (err) {
    formMsg.textContent = 'Error: ' + err.message;
    formMsg.className = 'form-msg error';
  }
});

loadCapsules();
