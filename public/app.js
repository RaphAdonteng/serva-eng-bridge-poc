const reviewerInput = document.getElementById('reviewer-name');
reviewerInput.value = localStorage.getItem('reviewerName') || 'Local Reviewer';
reviewerInput.addEventListener('change', () => localStorage.setItem('reviewerName', reviewerInput.value));
function reviewerName() { return reviewerInput.value.trim() || 'Local Reviewer'; }

// --- Tabs ---
document.querySelectorAll('.tab-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.tab-btn').forEach((b) => b.classList.remove('active'));
    document.querySelectorAll('.tab-panel').forEach((p) => p.classList.remove('active'));
    btn.classList.add('active');
    document.getElementById(btn.dataset.tab).classList.add('active');
    if (btn.dataset.tab === 'track-b') loadTrackBQueue();
    if (btn.dataset.tab === 'audit') loadAuditLog();
  });
});

async function api(path, opts) {
  const res = await fetch(path, opts);
  const body = await res.json();
  if (!res.ok) throw new Error(body.error || 'Request failed');
  return body;
}

function el(tag, attrs = {}, children = []) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'text') node.textContent = v;
    else if (k.startsWith('on')) node.addEventListener(k.slice(2), v);
    else node.setAttribute(k, v);
  }
  for (const c of [].concat(children)) node.appendChild(c);
  return node;
}

function statusBadge(status) {
  return el('span', { class: `badge status-${status.replace(/ /g, '-')}`, text: status });
}

// --- Track A: Candidate Queue ---
const TRACK_A_DECISIONS = ['Approve', 'Reject', 'Defer', 'Needs Clarification', 'Promote Exception'];

function buildDecisionForm(itemNumber, onDone) {
  const form = el('div', { class: 'action-form' });
  const select = el('select');
  for (const d of TRACK_A_DECISIONS) select.appendChild(el('option', { value: d, text: d }));
  const reason = el('input', { type: 'text', placeholder: 'Reason' });
  const followUp = el('input', { type: 'date' });
  const owner = el('input', { type: 'text', placeholder: 'Owner / question' });
  const submit = el('button', { class: 'primary', text: 'Submit' });

  function syncFields() {
    const d = select.value;
    reason.style.display = ['Reject', 'Defer', 'Promote Exception'].includes(d) ? '' : 'none';
    followUp.style.display = d === 'Defer' ? '' : 'none';
    owner.style.display = d === 'Needs Clarification' ? '' : 'none';
  }
  select.addEventListener('change', syncFields);
  syncFields();

  submit.addEventListener('click', async () => {
    try {
      await api('/api/track-a/decisions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          itemNumber,
          decision: select.value,
          reason: reason.value || null,
          followUpDate: followUp.value || null,
          ownerOrQuestion: owner.value || null,
          reviewer: reviewerName(),
        }),
      });
      onDone();
    } catch (err) {
      alert(err.message);
    }
  });

  form.append(select, reason, followUp, owner, submit);
  return form;
}

function renderCandidateRow(candidate, container, reload) {
  const row = el('tr');
  const rules = candidate.matchedRules.join(', ') || '(manual)';
  const decisionText = candidate.latestDecision ? `${candidate.latestDecision.action} — ${candidate.latestDecision.reviewer}` : '(none yet)';

  row.append(
    el('td', { text: candidate.itemNumber }),
    el('td', { text: candidate.description || '' }),
    el('td', { text: candidate.revision || '' }),
    el('td', { text: rules }),
    el('td', { text: decisionText })
  );

  if (candidate.mismatchDetails && candidate.mismatchDetails.length > 0) {
    const list = el('ul', { class: 'mismatch-list' });
    candidate.mismatchDetails.forEach((m) => list.appendChild(el('li', { text: m })));
    const td = el('td');
    td.appendChild(list);
    row.appendChild(td);
  } else {
    row.appendChild(el('td'));
  }

  const actionTd = el('td');
  const toggleBtn = el('button', { text: 'Decide' });
  actionTd.appendChild(toggleBtn);
  row.appendChild(actionTd);

  toggleBtn.addEventListener('click', () => {
    const existing = row.nextSibling;
    if (existing && existing.classList && existing.classList.contains('inline-form-row')) {
      existing.remove();
      return;
    }
    const formRow = el('tr', { class: 'inline-form-row' });
    const formTd = el('td', { colspan: '7' });
    formTd.appendChild(buildDecisionForm(candidate.itemNumber, reload));
    formRow.appendChild(formTd);
    row.after(formRow);
  });

  container.appendChild(row);
}

const CANDIDATE_PAGE_SIZE = 25;
let candidateCache = [];

async function loadCandidateQueue() {
  const container = document.getElementById('candidate-queue');
  container.innerHTML = 'Loading…';
  candidateCache = await api('/api/track-a/candidates');
  renderCandidateQueue();
}

function renderCandidateQueue() {
  const container = document.getElementById('candidate-queue');
  container.innerHTML = '';
  if (candidateCache.length === 0) {
    container.appendChild(el('div', { class: 'empty-state', text: 'No candidates.' }));
    return;
  }

  const filterBox = el('div', { class: 'lookup-box' });
  const filterInput = el('input', { type: 'text', placeholder: 'Filter by item number or description…', id: 'candidate-filter' });
  filterBox.appendChild(filterInput);
  container.appendChild(filterBox);

  const countLine = el('div', { class: 'hint' });
  container.appendChild(countLine);

  const table = el('table');
  const thead = el('tr');
  ['Item', 'Description', 'Revision', 'Matched Rules', 'Latest Decision', 'Acumatica Mismatch', 'Action'].forEach((h) =>
    thead.appendChild(el('th', { text: h }))
  );
  table.appendChild(el('thead', {}, thead));
  const tbody = el('tbody');
  table.appendChild(tbody);
  container.appendChild(table);

  function renderRows() {
    const query = filterInput.value.trim().toLowerCase();
    const filtered = query
      ? candidateCache.filter((c) => c.itemNumber.toLowerCase().includes(query) || (c.description || '').toLowerCase().includes(query))
      : candidateCache;
    const shown = query ? filtered : filtered.slice(0, CANDIDATE_PAGE_SIZE);
    countLine.textContent = query
      ? `${filtered.length} of ${candidateCache.length} candidate(s) match "${query}".`
      : `Showing first ${shown.length} of ${candidateCache.length} candidate(s) — type in the box above to search the rest.`;
    tbody.innerHTML = '';
    shown.forEach((c) => renderCandidateRow(c, tbody, loadCandidateQueue));
  }

  filterInput.addEventListener('input', renderRows);
  renderRows();
}

async function loadExcludedQueue() {
  const container = document.getElementById('excluded-queue');
  container.innerHTML = 'Loading…';
  const excluded = await api('/api/track-a/excluded');
  container.innerHTML = '';
  if (excluded.length === 0) {
    container.appendChild(el('div', { class: 'empty-state', text: 'No excluded items.' }));
    return;
  }
  const table = el('table');
  const thead = el('tr');
  ['Item', 'Description', 'Status Code', 'Latest Decision'].forEach((h) => thead.appendChild(el('th', { text: h })));
  table.appendChild(el('thead', {}, thead));
  const tbody = el('tbody');
  excluded.forEach((item) => {
    const row = el('tr');
    row.append(
      el('td', { text: item.itemNumber }),
      el('td', { text: item.description || '' }),
      el('td', { text: item.statusCode || '' }),
      el('td', { text: item.latestDecision ? `${item.latestDecision.action} — ${item.latestDecision.reviewer}` : '(none)' })
    );
    tbody.appendChild(row);
  });
  table.appendChild(tbody);
  container.appendChild(table);
}

// --- Manual lookup ---
document.getElementById('lookup-btn').addEventListener('click', doLookup);
document.getElementById('lookup-input').addEventListener('keydown', (e) => { if (e.key === 'Enter') doLookup(); });

async function doLookup() {
  const itemNumber = document.getElementById('lookup-input').value.trim();
  const container = document.getElementById('lookup-result');
  if (!itemNumber) return;
  container.innerHTML = 'Looking up…';
  try {
    const result = await api(`/api/track-a/lookup/${encodeURIComponent(itemNumber)}`);
    container.innerHTML = '';
    const card = el('card' in {} ? 'div' : 'div', { class: 'card' });
    card.appendChild(el('div', { text: `${result.itemNumber} — ${result.description || '(no description)'}` }));
    card.appendChild(el('div', { text: `Revision: ${result.revision || '(none)'} · UoM: ${result.uom || '(none)'} · Status code: ${result.statusCode || '(none)'}` }));
    card.appendChild(el('div', {
      text: result.isCandidate
        ? `Already a candidate via: ${result.matchedRules.join(', ')}`
        : 'Not currently a candidate — not created/released, not on a released EBOM, and no Acumatica mismatch found.',
    }));
    if (result.latestDecision) {
      card.appendChild(el('div', { text: `Latest decision: ${result.latestDecision.action} — ${result.latestDecision.reviewer}` }));
    }
    card.appendChild(buildDecisionForm(result.itemNumber, () => { doLookup(); loadCandidateQueue(); loadExcludedQueue(); }));
    container.appendChild(card);
  } catch (err) {
    container.innerHTML = '';
    container.appendChild(el('div', { class: 'empty-state', text: err.message }));
  }
}

// --- Track B ---
async function loadTrackBQueue() {
  const container = document.getElementById('track-b-queue');
  container.innerHTML = 'Loading…';
  const queue = await api('/api/track-b/queue');
  container.innerHTML = '';
  if (queue.length === 0) {
    container.appendChild(el('div', { class: 'empty-state', text: 'No EBOM parents in scope.' }));
    return;
  }
  const table = el('table');
  const thead = el('tr');
  ['Parent Item', 'Branch', 'Status', ''].forEach((h) => thead.appendChild(el('th', { text: h })));
  table.appendChild(el('thead', {}, thead));
  const tbody = el('tbody');
  queue.forEach((c) => {
    const row = el('tr');
    row.append(el('td', { text: c.parentItem }), el('td', { text: c.branch }), el('td', {}, statusBadge(c.status)));
    const viewBtn = el('button', { text: 'View' });
    viewBtn.addEventListener('click', () => loadTrackBDetail(c.parentItem, c.branch));
    const actionTd = el('td');
    actionTd.appendChild(viewBtn);
    row.appendChild(actionTd);
    tbody.appendChild(row);
  });
  table.appendChild(tbody);
  container.appendChild(table);
}

async function loadTrackBDetail(parentItem, branch) {
  const container = document.getElementById('track-b-detail');
  container.innerHTML = 'Loading…';
  const detail = await api(`/api/track-b/parent/${encodeURIComponent(parentItem)}?branch=${encodeURIComponent(branch)}`);
  container.innerHTML = '';
  const card = el('div', { class: 'card' });
  card.appendChild(el('h3', { text: `${detail.parentItem} (branch ${detail.branch})` }));
  card.appendChild(statusBadge(detail.status));

  if (detail.status === 'Manually Deferred') {
    card.appendChild(el('div', { text: `Reason: ${detail.reason} · Follow-up: ${detail.followUpDate}` }));
    const undoBtn = el('button', { text: 'Resume Review (un-defer)' });
    undoBtn.addEventListener('click', async () => {
      await api('/api/track-b/decisions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ parentItem, branch, action: 'Resume Review', reviewer: reviewerName() }),
      });
      loadTrackBQueue();
      loadTrackBDetail(parentItem, branch);
    });
    card.appendChild(undoBtn);
  } else {
    if (detail.detail && detail.detail.missingComponents && detail.detail.missingComponents.length > 0) {
      const list = el('ul', { class: 'missing-list' });
      detail.detail.missingComponents.forEach((c) => list.appendChild(el('li', { text: `Missing from Acumatica: ${c}` })));
      if (detail.detail.parentMissing) list.appendChild(el('li', { text: `Parent item ${detail.parentItem} missing from Acumatica` }));
      card.appendChild(list);
    }
    if (detail.detail && detail.detail.reason) {
      card.appendChild(el('div', { text: detail.detail.reason }));
    }
    if (detail.detail && detail.detail.ebomRevision !== undefined) {
      card.appendChild(el('div', { text: `2BB EBOM revision: ${detail.detail.ebomRevision} · Acumatica MBOM revision(s): ${detail.detail.mbomRevisions.join(', ')}` }));
    }

    const deferForm = el('div', { class: 'action-form' });
    const reason = el('input', { type: 'text', placeholder: 'Reason' });
    const followUp = el('input', { type: 'date' });
    const deferBtn = el('button', { text: 'Manually Defer' });
    deferBtn.addEventListener('click', async () => {
      try {
        await api('/api/track-b/decisions', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ parentItem, branch, action: 'Manually Deferred', reason: reason.value, followUpDate: followUp.value, reviewer: reviewerName() }),
        });
        loadTrackBQueue();
        loadTrackBDetail(parentItem, branch);
      } catch (err) {
        alert(err.message);
      }
    });
    deferForm.append(reason, followUp, deferBtn);
    card.appendChild(deferForm);
  }

  // Line diff
  card.appendChild(el('h4', { text: 'Line diff (2BB EBOM vs mock Acumatica MBOM)' }));
  const diffTable = el('table');
  const diffHead = el('tr');
  ['Component', 'In EBOM', 'In MBOM', 'EBOM Qty', 'MBOM Qty', ''].forEach((h) => diffHead.appendChild(el('th', { text: h })));
  diffTable.appendChild(el('thead', {}, diffHead));
  const diffBody = el('tbody');
  detail.lineDiff.forEach((d) => {
    const row = el('tr');
    row.append(
      el('td', { text: d.componentItem }),
      el('td', { text: d.inEbom ? 'yes' : 'no' }),
      el('td', { text: d.inMbom ? 'yes' : 'no' }),
      el('td', { text: d.ebomQty ?? '' }),
      el('td', { text: d.mbomQty ?? '' }),
      el('td', { text: d.qtyMismatch ? 'QTY MISMATCH' : '' })
    );
    diffBody.appendChild(row);
  });
  diffTable.appendChild(diffBody);
  card.appendChild(diffTable);

  if (detail.draftMbom) {
    card.appendChild(el('h4', { text: 'Draft MBOM prefill (reviewer-editable, not final)' }));
    const draftTable = el('table');
    const draftHead = el('tr');
    ['Parent', 'Component', 'Qty', 'UoM', 'EBOM Revision'].forEach((h) => draftHead.appendChild(el('th', { text: h })));
    draftTable.appendChild(el('thead', {}, draftHead));
    const draftBody = el('tbody');
    detail.draftMbom.lines.forEach((l) => {
      const row = el('tr');
      row.append(
        el('td', { text: l.parentItem }),
        el('td', { text: l.componentItem }),
        el('td', { text: l.qtyPer }),
        el('td', { text: l.uom }),
        el('td', { text: l.ebomRevision || '' })
      );
      draftBody.appendChild(row);
    });
    draftTable.appendChild(draftBody);
    card.appendChild(draftTable);
  }

  container.appendChild(card);
}

// --- Export ---
document.getElementById('preview-export-btn').addEventListener('click', async () => {
  const container = document.getElementById('export-result');
  container.innerHTML = 'Loading…';
  const result = await api('/api/track-a/export');
  container.innerHTML = '';
  container.appendChild(el('div', { text: `${result.includedCount} record(s) included.` }));
  if (result.skipped.length > 0) {
    const list = el('ul', { class: 'missing-list' });
    result.skipped.forEach((s) => list.appendChild(el('li', { text: `${s.itemNumber}: missing ${s.missingFields.join(', ')}` })));
    container.appendChild(el('div', { text: `${result.skipped.length} record(s) skipped due to missing required fields:` }));
    container.appendChild(list);
  }
  const pre = el('pre');
  pre.textContent = result.csv;
  container.appendChild(pre);
});

// --- Audit log ---
async function loadAuditLog() {
  const container = document.getElementById('audit-log');
  container.innerHTML = 'Loading…';
  const log = await api('/api/audit');
  container.innerHTML = '';
  if (log.length === 0) {
    container.appendChild(el('div', { class: 'empty-state', text: 'No decisions recorded yet.' }));
    return;
  }
  const table = el('table');
  const thead = el('tr');
  ['Track', 'Entity', 'Action', 'Reason', 'Follow-up', 'Owner/Question', 'Reviewer', 'Decided At'].forEach((h) => thead.appendChild(el('th', { text: h })));
  table.appendChild(el('thead', {}, thead));
  const tbody = el('tbody');
  log.forEach((entry) => {
    const row = el('tr');
    row.append(
      el('td', { text: entry.track }),
      el('td', { text: entry.entity_key }),
      el('td', { text: entry.action }),
      el('td', { text: entry.reason || '' }),
      el('td', { text: entry.follow_up_date || '' }),
      el('td', { text: entry.owner_or_question || '' }),
      el('td', { text: entry.reviewer }),
      el('td', { text: entry.decided_at })
    );
    tbody.appendChild(row);
  });
  table.appendChild(tbody);
  container.appendChild(table);
}

loadCandidateQueue();
loadExcludedQueue();
