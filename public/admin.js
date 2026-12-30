// Time Capsule admin: review pending uploads, approve/reject, delete approved.
// Key is kept in sessionStorage only (gone when the tab closes).
const keySection = document.getElementById('keySection');
const queueSection = document.getElementById('queueSection');
const keyMsg = document.getElementById('keyMsg');
let adminKey = ''; // Always ask for the key when the admin page opens.

function esc(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

async function api(path, opts = {}) {
  const res = await fetch(path, {
    ...opts,
    headers: { ...(opts.headers || {}), 'x-admin-key': adminKey }
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || ('Request failed (' + res.status + ')'));
  return data;
}

function entryHtml(c, actionsHtml) {
  const photos = `
    <div class="admin-photos">
      <figure><img src="${esc(c.oldPhoto)}" alt="Old photo"><figcaption>THEN ${esc(c.oldYear || '')}</figcaption></figure>
      ${c.newPhoto
        ? `<figure><img src="${esc(c.newPhoto)}" alt="Current photo"><figcaption>NOW ${esc(c.newYear || '')}</figcaption></figure>`
        : '<figure class="no-photo"><figcaption>No current photo</figcaption></figure>'}
    </div>`;
  const where = [c.street, c.town, c.state].filter(Boolean).join(', ');
  const pin = (isFinite(c.lat) && isFinite(c.lon))
    ? `Map pin: ${Number(c.lat).toFixed(4)}, ${Number(c.lon).toFixed(4)}`
    : '⚠️ No map pin found for this place — it will show in the list but not on the map.';
  return `<article class="card admin-card" id="admin-${c.id}">
    <h3>${esc(c.title)}</h3>
    <div class="place">${esc(where)}</div>
    ${photos}
    ${c.story ? `<p class="story">${esc(c.story)}</p>` : ''}
    <div class="credits">
      Credit: ${esc(c.creditOld || '')}${c.creditNew && c.creditNew !== c.creditOld ? ' / ' + esc(c.creditNew) : ''}<br>
      ${esc(pin)}<br>
      Sent: ${esc((c.createdAt || '').slice(0, 10))}
    </div>
    <div class="actions admin-actions">${actionsHtml}</div>
  </article>`;
}

async function loadViews() { const box = document.getElementById('viewsBox'); try { const v = await api('/api/admin/views'); const rows = (v.towns || []).map(t => `<div style="display:flex;justify-content:space-between;max-width:520px;border-bottom:1px solid #999;padding:.3rem 0"><span>${esc(t.town)}</span><strong>${t.count}</strong></div>`).join(''); box.innerHTML = `<div style="font-size:2rem;font-weight:bold;margin-bottom:.5rem">Total site views: ${v.total}</div>` + (rows || '<div>No town views yet.</div>'); } catch (e) { box.textContent = 'Views could not load: ' + e.message; } }

async function loadQueue() {
  const [pending, approved] = await Promise.all([
    api('/api/admin/pending'),
    api('/api/admin/approved')
  ]);
  document.getElementById('pendingTitle').textContent = `Waiting for review (${pending.length})`;
  document.getElementById('approvedTitle').textContent = `On the site now (${approved.length})`;
  document.getElementById('pendingList').innerHTML = pending.length
    ? '<button class="big approve" onclick="approveAllWaiting()">Approve all waiting</button>' + pending.map(c => entryHtml(c, `
        <button class="big approve" onclick="approveEntry('${c.id}')">✓ Approve — put it on the site</button>
        <button class="big danger" onclick="rejectEntry('${c.id}')">✕ Reject — delete it</button>`)).join('')
    : '<p class="empty">Nothing waiting. New uploads will show up here for your OK.</p>';
  document.getElementById('approvedList').innerHTML = approved.length
    ? approved.map(c => entryHtml(c, `
        <button class="danger" onclick="deleteEntry('${c.id}')">Delete from site</button>`)).join('')
    : '<p class="empty">Nothing on the site yet.</p>';
  keySection.hidden = true;
  queueSection.hidden = false;
  loadViews();
}

window.approveEntry = async function (id) {
  try { await api(`/api/admin/${encodeURIComponent(id)}/approve`, { method: 'POST' }); await loadQueue(); }
  catch (e) { alert('Could not approve: ' + e.message); }
};
window.approveAllWaiting = async function () {
  try { await api('/api/admin/approve-all', { method: 'POST' }); await loadQueue(); }
  catch (e) { alert('Could not approve all: ' + e.message); }
};
window.rejectEntry = async function (id) {
  if (!confirm('Reject this upload? The entry and its photos are deleted for good.')) return;
  try { await api(`/api/admin/${encodeURIComponent(id)}/reject`, { method: 'POST' }); await loadQueue(); }
  catch (e) { alert('Could not reject: ' + e.message); }
};
window.deleteEntry = async function (id) {
  if (!confirm('Delete this place from the site? The entry and its photos are deleted for good.')) return;
  try { await api(`/api/admin/${encodeURIComponent(id)}`, { method: 'DELETE' }); await loadQueue(); }
  catch (e) { alert('Could not delete: ' + e.message); }
};

document.getElementById('keyForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  adminKey = document.getElementById('keyInput').value.trim();
  keyMsg.textContent = 'Checking…';
  keyMsg.className = 'form-msg';
  try {
    await loadQueue();
    keyMsg.textContent = '';
  } catch (err) {
    keyMsg.textContent = err.message;
    keyMsg.className = 'form-msg error';
  }
});
document.getElementById('refreshBtn').addEventListener('click', () => loadQueue().catch(e => alert(e.message)));
document.getElementById('forgetBtn').addEventListener('click', () => {
  adminKey = '';
  queueSection.hidden = true;
  keySection.hidden = false;
});

