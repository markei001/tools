const search = document.getElementById('search');

function filter() {
  const words = search.value.toLowerCase().split(/\s+/).filter(Boolean);
  let shown = 0;
  for (const card of document.querySelectorAll('.card')) {
    const text = card.textContent.toLowerCase();
    card.hidden = !words.every(word => text.includes(word));
    if (!card.hidden) shown++;
  }
  document.getElementById('none').textContent = shown ? '' : 'No tool matches that search.';
}

search.addEventListener('input', filter);
filter();
