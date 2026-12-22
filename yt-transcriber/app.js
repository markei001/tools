// Demo only: no real transcription happens yet.
const kind = document.body.dataset.kind;
const key = 'tools-history-' + kind;
const $ = id => document.getElementById(id);

function validLink(value) {
  let url;
  try { url = new URL(/^[a-z][\w+.-]*:/i.test(value) ? value : 'https://' + value); } catch { return false; }
  if (!['http:', 'https:'].includes(url.protocol)) return false;
  const host = url.hostname.replace(/^(www|m|music)\./, '');
  const path = url.pathname;
  if (kind === 'reel') return host === 'instagram.com' && /^\/(share\/|[\w.]+\/)?reels?\/[\w-]+\/?$/.test(path);
  if (host === 'youtu.be') return /^\/[\w-]+\/?$/.test(path);
  if (host !== 'youtube.com') return false;
  if (path === '/watch') return /^[\w-]+$/.test(url.searchParams.get('v') || '');
  return /^\/(shorts|live|embed)\/[\w-]+\/?$/.test(path);
}

// Storage can be blocked or hold bad data; history then just starts empty.
function load() {
  try {
    const list = JSON.parse(localStorage.getItem(key));
    return Array.isArray(list) ? list.filter(x => typeof x === 'string') : [];
  } catch { return []; }
}
let history = load();

function save() {
  try { localStorage.setItem(key, JSON.stringify(history)); } catch {}
}

function show(link) {
  $('source').textContent = link;
  $('text').textContent = 'Sample transcript. The real text will appear here once this tool is connected.';
  $('result').hidden = false;
}

function render() {
  $('history').replaceChildren(...history.map(link => {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = link;
    button.onclick = () => { $('link').value = link; setError(''); show(link); };
    const li = document.createElement('li');
    li.append(button);
    return li;
  }));
  if (!history.length) {
    const li = document.createElement('li');
    li.className = 'quiet';
    li.textContent = 'Nothing yet.';
    $('history').append(li);
  }
  $('clear').hidden = !history.length;
}

function setError(message) {
  $('error').textContent = message;
  $('error').hidden = !message;
  $('link').setAttribute('aria-invalid', !!message);
}

$('form').addEventListener('submit', event => {
  event.preventDefault();
  const link = $('link').value.trim();
  const ok = validLink(link);
  setError(ok ? '' : kind === 'reel' ? 'Enter an Instagram reel link.' : 'Enter a YouTube video link.');
  if (!ok) {
    $('result').hidden = true;
    return;
  }
  history = [link, ...history.filter(x => x !== link)].slice(0, 20);
  save();
  render();
  show(link);
});

$('clear').addEventListener('click', () => {
  history = [];
  save();
  render();
  $('result').hidden = true;
  $('link').focus();
});

// Keep up with changes made in another browser tab, so it is not overwritten.
window.addEventListener('storage', event => {
  if (event.key !== key && event.key !== null) return;
  history = load();
  render();
});

render();
