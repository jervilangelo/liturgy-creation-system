// Opt-in build check. Print only catalog metadata, never headers, errors or Scripture.
const api = async (path) => {
  const res = await fetch('https://rest.api.bible/v1/bibles' + path, {
    redirect: 'error',
    headers: { 'api-key': process.env.REST_API_BIBLE.trim() },
    signal: AbortSignal.timeout(9000),
  })
  if (!res.ok) throw new Error(String(res.status))
  return (await res.json()).data
}
try {
  const catalog = await api('')
  for (const b of catalog.filter(
    (b) =>
      b.language.id === 'eng' &&
      /KJV|NASB|NIV|New International|New American Standard|King James/i.test(b.abbreviation + ' ' + b.name),
  )) {
    console.log('Edition', JSON.stringify([b.id, b.abbreviation, b.name, b.description, b.language.id]))
    if (/New King|NKJV/i.test(b.name)) continue
    const info = await api('/' + b.id)
    console.log('Rights', JSON.stringify([info.copyright, info.info?.slice(0, 200)]).slice(0, 450))
    const books = await api('/' + b.id + '/books')
    console.log('Canon', books.map((v) => v.id).join(' '))
  }
  console.log('Catalog size', catalog.length)
} catch (e) {
  console.log('Catalog unavailable', /^\d+$/.test(e.message) ? e.message : 'check configuration')
}
