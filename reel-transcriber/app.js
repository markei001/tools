// Talks to server.py, which downloads the reel and runs Whisper on this computer.
const key = 'tools-history-reel';
const savedKey = 'tools-transcripts-reel';
const $ = id => document.getElementById(id);

function validLink(value) {
  let url;
  try { url = new URL(/^[a-z][\w+.-]*:/i.test(value) ? value : 'https://' + value); } catch { return false; }
  if (!['http:', 'https:'].includes(url.protocol)) return false;
  return url.hostname.replace(/^(www|m)\./, '') === 'instagram.com' &&
    /^\/(share\/((reels?|p)\/)?|([\w.]+\/)?(reels?|p)\/)[\w-]+\/?$/.test(url.pathname);
}

// Storage can be blocked or hold bad data; history then just starts empty.
function read(name, fallback, ok) {
  try {
    const value = JSON.parse(localStorage.getItem(name));
    return ok(value) ? value : fallback;
  } catch { return fallback; }
}
const load = () => read(key, [], Array.isArray).filter(x => typeof x === 'string');
const loadSaved = () => read(savedKey, {}, v => v && typeof v === 'object' && !Array.isArray(v));
let history = load();
let saved = loadSaved();

function save() {
  // Keep transcripts only for links that are still in the history.
  saved = Object.fromEntries(history.filter(l => Object.hasOwn(saved, l)).map(l => [l, saved[l]]));
  try {
    localStorage.setItem(key, JSON.stringify(history));
    localStorage.setItem(savedKey, JSON.stringify(saved));
  } catch {}
}

function show(source, result) {
  $('source').textContent = source;
  const handle = result.handle ? '@' + result.handle : '';
  $('creator').textContent = [result.creator, handle].filter(Boolean).join(' · ');
  $('text').textContent = result.text || 'No speech found in this video.';
  $('copy').hidden = !result.text;
  $('copy').textContent = 'Copy transcript';
  $('caption').textContent = result.caption || '';
  $('caption-box').hidden = !result.caption;
  $('result').hidden = false;
}

function render() {
  $('history').replaceChildren(...history.map(link => {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = link;
    button.onclick = () => {
      $('link').value = link;
      setError('');
      if (Object.hasOwn(saved, link)) show(link, saved[link]);
      else $('form').requestSubmit();
    };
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

let working = false;
let timer;

function setWorking(on) {
  working = on;
  $('go').disabled = $('file').disabled = on;
  clearInterval(timer);
  const started = Date.now();
  const tick = () => {
    const seconds = Math.round((Date.now() - started) / 1000);
    $('status').textContent = `Working… ${seconds}s. The first run downloads the model and takes longer.`;
  };
  $('status').textContent = '';
  if (on) { tick(); timer = setInterval(tick, 1000); }
}

async function send(path, body) {
  if (location.protocol === 'file:') {
    throw new Error('Start the server with ".venv/bin/python server.py" and open http://127.0.0.1:8000/');
  }
  let response;
  try {
    response = await fetch(path, { method: 'POST', headers: { 'X-Tools': '1' }, body });
  } catch {
    throw new Error('Cannot reach the server. Is server.py still running?');
  }
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || 'The server returned an error. Is it server.py?');
  return data;
}

async function run(path, body, source, link) {
  if (working) return;
  setError('');
  $('result').hidden = true;
  setWorking(true);
  try {
    const result = await send(path, body);
    if (link) {
      history = [link, ...history.filter(x => x !== link)].slice(0, 20);
      saved[link] = result;
      save();
      render();
    }
    show(source, result);
  } catch (error) {
    setError(error.message);
  } finally {
    setWorking(false);
  }
}

$('form').addEventListener('submit', event => {
  event.preventDefault();
  if (working) return;
  const link = $('link').value.trim();
  if (!validLink(link)) {
    $('result').hidden = true;
    setError('Enter an Instagram reel link.');
    return;
  }
  run('/api/link', JSON.stringify({ link }), link, link);
});

$('file').addEventListener('change', () => {
  const file = $('file').files[0];
  $('file').value = '';
  if (!file) return;
  if (file.size > 200 * 1024 * 1024) return setError('The file is larger than 200 MB.');
  run('/api/file', file, file.name);
});

$('copy').addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText($('text').textContent);
    $('copy').textContent = 'Copied';
  } catch {
    $('copy').textContent = 'Copy failed';
  }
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
  if (![key, savedKey, null].includes(event.key)) return;
  history = load();
  saved = loadSaved();
  render();
});

render();
