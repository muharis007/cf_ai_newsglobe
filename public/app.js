// ---------- Session management ----------
// One session id per browser, stored in localStorage. Maps 1:1 to a Durable
// Object instance on the backend.
const SESSION_KEY = 'newsglobe.sessionId';

function getSessionId() {
	let id = localStorage.getItem(SESSION_KEY);
	if (!id) {
		id = crypto.randomUUID();
		localStorage.setItem(SESSION_KEY, id);
	}
	return id;
}

// ---------- Masthead date ----------
function updateEditionDate() {
	const now = new Date();
	const weekday = now.toLocaleDateString('en-GB', { weekday: 'long' });
	const day = now.toLocaleDateString('en-GB', { day: '2-digit' });
	const month = now.toLocaleDateString('en-GB', { month: 'long' });
	const year = now.getFullYear();
	const hour = now.getHours();
	const edition = hour < 6 ? 'NIGHT' : hour < 12 ? 'MORNING' : hour < 18 ? 'AFTERNOON' : 'EVENING';
	document.getElementById('edition-date').textContent =
		`${weekday}, ${day} ${month} ${year} — ${edition} EDITION`.toUpperCase();
}

// ---------- Digest feed ----------
async function loadDigest() {
	const country = document.getElementById('country-filter').value;
	const params = new URLSearchParams({ limit: '20' });
	if (country) params.set('country', country);

	const feedList = document.getElementById('feed-list');
	feedList.innerHTML = '<div class="loading">Loading the latest digest…</div>';

	try {
		const res = await fetch(`/api/digest?${params}`);
		const data = await res.json();

		if (!data.entries || data.entries.length === 0) {
			feedList.innerHTML = `<div class="loading">${
				data.note ?? 'No entries yet. Trigger an ingestion run to populate the digest.'
			}</div>`;
			return;
		}

		// Populate the country filter once, from the full set of seen countries.
		populateCountryFilter(data.entries);

		feedList.innerHTML = '';
		for (const entry of data.entries) {
			feedList.appendChild(renderFeedItem(entry));
		}
	} catch (err) {
		console.error(err);
		feedList.innerHTML = '<div class="loading">Failed to load digest.</div>';
	}
}

function renderFeedItem(entry) {
	const el = document.createElement('article');
	el.className = 'feed-item';
	el.setAttribute('role', 'listitem');
	const published = new Date(entry.publishedAt);
	const timeStr = isNaN(published.getTime())
		? ''
		: published.toLocaleString('en-GB', {
				month: 'short',
				day: 'numeric',
				hour: '2-digit',
				minute: '2-digit',
			});

	el.innerHTML = `
		<div class="feed-item-meta">
			<span class="country">${escapeHtml(entry.country)}</span>
			<span>${escapeHtml(entry.source)}</span>
			${timeStr ? `<span>${escapeHtml(timeStr)}</span>` : ''}
		</div>
		<h3>${escapeHtml(entry.title)}</h3>
		<p>${escapeHtml(entry.summary)}</p>
		<a class="source-link" href="${encodeURI(entry.link)}" target="_blank" rel="noopener noreferrer">
			Read original →
		</a>
	`;
	return el;
}

function populateCountryFilter(entries) {
	const select = document.getElementById('country-filter');
	const existing = new Set(Array.from(select.options).map((o) => o.value));
	const countries = new Set(entries.map((e) => e.country));
	for (const country of countries) {
		if (!existing.has(country)) {
			const opt = document.createElement('option');
			opt.value = country;
			opt.textContent = country;
			select.appendChild(opt);
		}
	}
}

// ---------- Chat ----------
const chatMessages = document.getElementById('chat-messages');

function appendUserMessage(text) {
	const el = document.createElement('div');
	el.className = 'msg user';
	el.textContent = text;
	chatMessages.appendChild(el);
	chatMessages.scrollTop = chatMessages.scrollHeight;
}

function appendAssistantMessage(text, sources) {
	const el = document.createElement('div');
	el.className = 'msg assistant';
	const p = document.createElement('p');
	p.textContent = text;
	el.appendChild(p);
	if (sources && sources.length > 0) {
		const srcEl = document.createElement('div');
		srcEl.className = 'sources';
		srcEl.innerHTML =
			'Sources: ' +
			sources
				.map(
					(s, i) =>
						`<a href="${encodeURI(s.link)}" target="_blank" rel="noopener noreferrer" title="${escapeHtml(
							s.title
						)}">[${i + 1}] ${escapeHtml(s.source)}</a>`
				)
				.join(' · ');
		el.appendChild(srcEl);
	}
	chatMessages.appendChild(el);
	chatMessages.scrollTop = chatMessages.scrollHeight;
}

function appendTypingIndicator() {
	const el = document.createElement('div');
	el.className = 'msg assistant typing-msg';
	el.innerHTML = '<span class="typing"><span></span><span></span><span></span></span>';
	chatMessages.appendChild(el);
	chatMessages.scrollTop = chatMessages.scrollHeight;
	return el;
}

async function sendChat(message) {
	appendUserMessage(message);
	const typingEl = appendTypingIndicator();
	const sendBtn = document.getElementById('send-btn');
	sendBtn.disabled = true;

	try {
		const res = await fetch('/api/chat', {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ sessionId: getSessionId(), message }),
		});
		typingEl.remove();
		if (!res.ok) {
			const err = await res.json().catch(() => ({}));
			appendAssistantMessage(`Error: ${err.error ?? res.statusText}`);
			return;
		}
		const data = await res.json();
		appendAssistantMessage(data.reply, data.sources);
	} catch (err) {
		typingEl.remove();
		appendAssistantMessage(`Network error: ${err.message}`);
	} finally {
		sendBtn.disabled = false;
	}
}

async function resetChat() {
	await fetch('/api/chat/reset', {
		method: 'POST',
		headers: { 'Content-Type': 'application/json' },
		body: JSON.stringify({ sessionId: getSessionId() }),
	});
	// Also clear locally.
	chatMessages.innerHTML = '';
	const welcome = document.createElement('div');
	welcome.className = 'msg assistant welcome';
	welcome.innerHTML = '<p>Conversation reset. Ask me anything about the digest.</p>';
	chatMessages.appendChild(welcome);
}

// ---------- Ingestion trigger ----------
async function triggerIngestion() {
	const statusEl = document.getElementById('ingest-status');
	const btn = document.getElementById('ingest-btn');
	btn.disabled = true;
	statusEl.textContent = 'Starting workflow…';

	try {
		const res = await fetch('/api/ingest', { method: 'POST', body: '{}' });
		const data = await res.json();
		if (!res.ok) {
			statusEl.textContent = `Failed: ${data.error ?? res.statusText}`;
			return;
		}
		statusEl.textContent = `Workflow started (${data.instanceId.slice(0, 8)}). Refresh in ~1 min.`;
	} catch (err) {
		statusEl.textContent = `Error: ${err.message}`;
	} finally {
		btn.disabled = false;
	}
}

// ---------- Utils ----------
function escapeHtml(s) {
	return String(s)
		.replace(/&/g, '&amp;')
		.replace(/</g, '&lt;')
		.replace(/>/g, '&gt;')
		.replace(/"/g, '&quot;')
		.replace(/'/g, '&#39;');
}

// ---------- Wire up ----------
document.addEventListener('DOMContentLoaded', () => {
	updateEditionDate();
	loadDigest();

	document.getElementById('refresh-btn').addEventListener('click', loadDigest);
	document.getElementById('country-filter').addEventListener('change', loadDigest);
	document.getElementById('ingest-btn').addEventListener('click', triggerIngestion);
	document.getElementById('reset-chat').addEventListener('click', resetChat);

	const form = document.getElementById('chat-form');
	const input = document.getElementById('chat-input');
	form.addEventListener('submit', (e) => {
		e.preventDefault();
		const text = input.value.trim();
		if (!text) return;
		input.value = '';
		sendChat(text);
	});

	// Submit on Cmd/Ctrl+Enter or plain Enter (Shift+Enter = newline)
	input.addEventListener('keydown', (e) => {
		if (e.key === 'Enter' && !e.shiftKey) {
			e.preventDefault();
			form.requestSubmit();
		}
	});

	// Suggestion chips in the welcome message
	document.querySelectorAll('.suggestion').forEach((btn) => {
		btn.addEventListener('click', () => {
			input.value = btn.textContent;
			form.requestSubmit();
		});
	});
});
