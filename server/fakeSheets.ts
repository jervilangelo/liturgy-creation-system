/**
 * An in-memory stand-in for the parts of the Google Sheets API that Song Suggestion uses
 * (metadata, values, grid data, batchUpdate with updateCells / appendCells / copyPaste), plus the
 * Google token exchange. For tests and the local preview only: it never contacts Google.
 */
export interface FakeTab {
  sheetId: number
  title: string
  table?: { tableId: string; name: string; startRow: number; endRow: number; startCol: number; endCol: number }
  rows: (string | number | null)[][]
  formats?: Record<string, string>
}

export function fakeSheets(tabs: FakeTab[]) {
  const calls: { method: string; path: string; body?: unknown }[] = []
  let failNext = 0
  const cellAt = (t: FakeTab, r: number, c: number) => t.rows[r]?.[c] ?? null
  const set = (t: FakeTab, r: number, c: number, v: string | number | null) => {
    while (t.rows.length <= r) t.rows.push([])
    const row = t.rows[r]
    while (row.length <= c) row.push(null)
    row[c] = v
  }
  const lastDataRow = (t: FakeTab) => t.rows.reduce((last, row, i) => (row.some((v) => v !== null && v !== '') ? i : last), -1)
  const byTitle = (title: string) => tabs.find((t) => t.title === title.replace(/^'|'$/g, '').replace(/''/g, "'"))
  const byId = (id: number) => tabs.find((t) => t.sheetId === id)!
  const value = (cell: { userEnteredValue?: { stringValue?: string; numberValue?: number } }) => cell.userEnteredValue?.stringValue ?? cell.userEnteredValue?.numberValue ?? null

  const handler = async (input: string | URL | Request, init: RequestInit = {}): Promise<Response> => {
    const url = new URL(String(input))
    const ok = (body: unknown) => new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } })
    if (url.hostname === 'sts.googleapis.com') return ok({ access_token: 'fed' })
    if (url.hostname === 'iamcredentials.googleapis.com') return ok({ accessToken: 'tok', expireTime: new Date(Date.now() + 3600_000).toISOString() })
    if (url.hostname !== 'sheets.googleapis.com') throw new Error('Unexpected request ' + url)
    const method = (init.method ?? 'GET').toUpperCase()
    const path = decodeURIComponent(url.pathname.replace(/^\/v4\/spreadsheets\/[^/:]+/, ''))
    const body = init.body ? JSON.parse(String(init.body)) : undefined
    calls.push({ method, path: path + url.search, body })
    if (failNext > 0) {
      failNext--
      return new Response('{}', { status: 503 })
    }
    if (method === 'POST' && path === ':batchUpdate') {
      for (const req of body.requests as Record<string, any>[]) {
        if (req.updateCells) {
          const { range, rows } = req.updateCells
          const t = byId(range.sheetId)
          set(t, range.startRowIndex, range.startColumnIndex, value(rows[0].values[0]))
          const fmt = rows[0].values[0].userEnteredFormat?.numberFormat?.pattern
          if (fmt) (t.formats ??= {})[`${range.startRowIndex},${range.startColumnIndex}`] = fmt
        } else if (req.appendCells) {
          const a = req.appendCells
          const t = a.tableId ? tabs.find((x) => x.table?.tableId === a.tableId)! : byId(a.sheetId)
          const r = a.tableId ? Math.max(lastDataRow(t) + 1, t.table!.endRow) : lastDataRow(t) + 1
          ;(a.rows[0].values as any[]).forEach((cell, c) => {
            if (cell.userEnteredValue) set(t, r, c, value(cell))
            const fmt = cell.userEnteredFormat?.numberFormat?.pattern
            if (fmt) (t.formats ??= {})[`${r},${c}`] = fmt
          })
          if (a.tableId) t.table!.endRow = r + 1
        } else if (req.copyPaste) {
          /* formats only: nothing to model */
        } else throw new Error('Unsupported request ' + Object.keys(req))
      }
      return ok({})
    }
    if (method === 'GET' && path === '' && url.searchParams.get('fields')?.startsWith('sheets(properties(sheetId')) {
      return ok({ sheets: tabs.map((t) => ({ properties: { sheetId: t.sheetId, title: t.title }, tables: t.table ? [{ tableId: t.table.tableId, name: t.table.name, range: { startRowIndex: t.table.startRow, endRowIndex: t.table.endRow, startColumnIndex: t.table.startCol, endColumnIndex: t.table.endCol } }] : [] })) })
    }
    if (method === 'GET' && path === '' && url.searchParams.get('fields')?.startsWith('sheets(properties(title)')) {
      return ok({ sheets: tabs.map((t) => ({ properties: { title: t.title }, tables: t.table ? [{ name: t.table.name }] : [] })) })
    }
    if (method === 'GET' && path === '' && url.searchParams.get('ranges')) {
      const t = byTitle(url.searchParams.get('ranges')!)!
      return ok({ sheets: [{ data: [{ rowData: t.rows.map((row) => ({ values: row.map((v) => (v === null ? {} : typeof v === 'number' ? { effectiveValue: { numberValue: v }, formattedValue: String(v) } : { effectiveValue: { stringValue: v }, formattedValue: v })) })) }] }] })
    }
    if (method === 'GET' && path.startsWith('/values/')) {
      const t = byTitle(path.slice('/values/'.length))!
      return ok({ values: t.rows.map((row) => row.map((v) => v ?? '')) })
    }
    throw new Error(`Unsupported fake Sheets call ${method} ${path}${url.search}`)
  }
  return { fetch: handler, calls, tabs, cellAt, failNext: (n: number) => (failNext = n) }
}

/** The live spreadsheet's shape (December 2026), trimmed: for tests and the local preview. */
export function liveShape(): FakeTab[] {
  return [
    {
      sheetId: 0,
      title: 'Song List',
      table: { tableId: 't1', name: 'SongList', startRow: 3, endRow: 12, startCol: 0, endCol: 7 },
      rows: [
        [], [], [],
        ['TITLE OF SONGS', 'Lyrics Link', 'Last Sung', 'WORDS AND MUSIC BY', 'THEME', 'Remarks', 'Chords Link'],
        ['A MIGHTY FORTRESS IS OUR GOD', 'Lyrics', 46222, '', "God's Sovereignty, Refuge", '', 'Chords'],
        ['BE STILL MY SOUL', 'Lyrics', 46300, '', 'Trust in God', '', 'Chords'],
        ['JESUS IS MINE', 'Lyrics', 46200, '', 'Assurance', '', ''],
        ["'TIS SO SWEET TO TRUST IN JESUS", 'Lyrics', 46320, '', 'Trust in God', '', ''],
        ['THE LOVE OF GOD', '', 46383, '', 'Christ\'s Love', '', ''],
      ],
    },
    {
      sheetId: 1035228115,
      title: 'Proposed New Songs',
      rows: [
        ['Song Title', 'Schedule', 'Links'],
        ['Be Still My Soul', 45870],
        ['Jesus Is Mine', 46174],
        ['The Love of God', 46357],
        [], [],
        ['Because He Lives', null, 'https://www.youtube.com/watch?v=AMGoyT4TCSE&list=RDnwpXuHhpwKQ&index=9'],
        ['O Rejoice in the Lord', null, 'https://www.youtube.com/watch?v=u5q53hAk778&list=RDu5q53hAk778&start_radio=1'],
      ],
    },
  ]
}
