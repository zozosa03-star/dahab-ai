const ARABIC_DIACRITICS = /[\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g;

export function normalizeProjectSearch(value) {
  return String(value ?? '')
    .normalize('NFKC')
    .toLocaleLowerCase()
    .replace(ARABIC_DIACRITICS, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/\s+/g, ' ')
    .trim();
}

export function filterProjects(projects, query) {
  const normalizedQuery = normalizeProjectSearch(query);
  if (!normalizedQuery) return Array.isArray(projects) ? projects : [];
  if (!Array.isArray(projects)) return [];
  return projects.filter((project) => {
    const searchable = normalizeProjectSearch(`${project?.title ?? ''} ${project?.description ?? ''}`);
    return searchable.includes(normalizedQuery);
  });
}
