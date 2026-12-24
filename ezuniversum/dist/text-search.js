export function normalizeSearchText(text) {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[\u2018\u2019\u02bc]/g, "'")
    .replace(/[\u201c\u201d]/g, '"')
    .replace(/[\u2010-\u2015\u2212]/g, '-')
    .replace(/([a-z0-9])-(?=[a-z0-9]|$)/g, '$1 ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function bestNameMatch(items, nameOf, query) {
  const names = items.map(item => normalizeSearchText(nameOf(item)));
  const ranks = [name => name === query, name => name.startsWith(query), name => name.includes(query)];
  for (const matches of ranks) {
    const index = names.findIndex(matches);
    if (index !== -1) return items[index];
  }
  return items[0];
}
