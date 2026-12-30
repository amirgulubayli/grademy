// Chromium serialises this function into the isolated world of the active tab.
// Keep it self-contained. Never read forms, cookies, storage or link destinations.
export function readCourse() {
  if (
    location.protocol !== 'https:' ||
    !/\/course\/view\.php$/.test(location.pathname) ||
    !document.body.matches('#page-course-view-topics, [id^="page-course-view-"], .path-course-view')
  )
    return null
  const visible = (node) =>
    node &&
    node.checkVisibility({ visibilityProperty: true, opacityProperty: true }) &&
    !node.closest('[hidden], [aria-hidden="true"], .accesshide, .visually-hidden, .sr-only, .hidden, .dimmed')
  function title(node) {
    if (!visible(node)) return ''
    const parts = []
    const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT)
    while (walker.nextNode()) {
      const el = walker.currentNode.parentElement
      if (visible(el) && !el.closest('script, style, button, form, textarea, select, [contenteditable]'))
        parts.push(walker.currentNode.nodeValue)
    }
    const value = parts.join(' ').replace(/\s+/gu, ' ').trim()
    return /https?:|www\.|@|(?:token|sesskey|password|apikey)\s*[:=]|[\u202a-\u202e\u2066-\u2069]/iu.test(
      value,
    )
      ? ''
      : value
  }
  const name = title(document.querySelector('#page-header h1, header h1, h1'))
  if (!name) return null
  const seen = new Set(),
    sections = []
  for (const section of document.querySelectorAll(
    '[data-for="section"], li.section[id^="section-"], .course-section[id^="section-"]',
  )) {
    const label = title(section.querySelector('[data-for="section_title"], .sectionname, .section-title, h3'))
    const key = label.normalize('NFC').toLowerCase()
    if (!label || label.length > 130 || seen.has(key)) continue
    seen.add(key)
    const materials = new Set()
    for (const item of section.querySelectorAll(
      '.activityname .instancename, .activityinstance .instancename, .activityname a:not(:has(.instancename))',
    )) {
      if (
        item.closest('[data-for="section"], li.section[id^="section-"], .course-section[id^="section-"]') !==
        section
      )
        continue
      const value = title(item)
      if (value && value.length <= 130) materials.add(value)
      if (materials.size >= 80) break
    }
    sections.push({ label, materials: [...materials] })
    if (sections.length >= 80) break
  }
  return sections.length ? { name: name.slice(0, 96), sections } : null
}
