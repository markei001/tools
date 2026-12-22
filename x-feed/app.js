// Demo only: the posts are made up and nothing is pulled from X.
const key = 'tools-accounts';
const defaults = ['@account_one', '@account_two', '@account_three', '@account_four'];
const posts = [
  ['Post', 'Sample post: shipped a small update today.'],
  ['Reply', 'Sample reply: thanks, more coming soon.'],
  ['Post', 'Sample post: notes from this week.'],
  ['Reply', 'Sample reply: good question, will check.'],
];
const $ = id => document.getElementById(id);
const valid = h => typeof h === 'string' && /^@\w{1,15}$/.test(h);

function load() {
  try {
    const list = JSON.parse(localStorage.getItem(key));
    if (Array.isArray(list)) return list.filter(valid);
  } catch {}
  return [...defaults];
}
let accounts = load();
let selected = accounts[0];

function save() {
  try { localStorage.setItem(key, JSON.stringify(accounts)); } catch {}
}

function el(tag, text, className) {
  const node = document.createElement(tag);
  node.textContent = text;
  if (className) node.className = className;
  return node;
}

function selectedTab() {
  return $('tabs').querySelector('[aria-pressed=true]');
}

function render() {
  $('tabs').replaceChildren(...accounts.map(handle => {
    const tab = el('button', handle);
    tab.type = 'button';
    tab.setAttribute('aria-pressed', handle === selected);
    tab.onclick = () => { selected = handle; render(); selectedTab().focus(); };
    return tab;
  }));
  $('accounts').replaceChildren(...accounts.map((handle, index) => {
    const li = el('li', '');
    const remove = el('button', '×', 'quiet');
    remove.type = 'button';
    remove.setAttribute('aria-label', 'Remove ' + handle);
    remove.onclick = () => {
      accounts = accounts.filter(a => a !== handle);
      if (selected === handle) selected = accounts[0];
      save();
      render();
      const buttons = $('accounts').querySelectorAll('button');
      (buttons[Math.min(index, buttons.length - 1)] || $('handle')).focus();
    };
    li.append(el('span', handle), remove);
    return li;
  }));
  $('feed-title').textContent = selected ? selected + ' feed' : 'No accounts yet. Add one to see its feed.';
  $('feed').replaceChildren(...(selected ? posts : []).map(([type, text]) => {
    const li = el('li', '', type === 'Reply' ? 'reply' : '');
    li.append(el('div', type + ' · ' + selected, 'meta'), el('div', text));
    return li;
  }));
}

$('add').addEventListener('submit', event => {
  event.preventDefault();
  const handle = '@' + $('handle').value.trim().replace(/^@/, '');
  const existing = accounts.find(a => a.toLowerCase() === handle.toLowerCase());
  $('error').hidden = valid(handle);
  $('handle').setAttribute('aria-invalid', !valid(handle));
  if (!valid(handle)) {
    $('error').textContent = 'Use 1–15 letters, numbers or underscores.';
    return;
  }
  if (!existing) accounts.push(handle);
  selected = existing || handle;
  $('handle').value = '';
  save();
  render();
  selectedTab().scrollIntoView({ block: 'nearest', inline: 'nearest' });
});

// Keep up with changes made in another browser tab, so it is not overwritten.
window.addEventListener('storage', event => {
  if (event.key !== key && event.key !== null) return;
  accounts = load();
  if (!accounts.includes(selected)) selected = accounts[0];
  render();
});

render();
