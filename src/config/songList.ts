/**
 * Where the live song library lives. Only the location is configured here;
 * the songs themselves are always read from the sheet.
 */
export const SONGLIST = {
  spreadsheetId: import.meta.env.VITE_SONGLIST_SPREADSHEET_ID || '1_ksiD3P4ClBijGepPI7jqtGwxqKtt9oARny3V_VZlqM',
  sheetName: import.meta.env.VITE_SONGLIST_SHEET_NAME || 'SongList',
  /** Server endpoints (Vercel). Unset on the GitHub Pages prototype. */
  songsApiUrl: import.meta.env.VITE_SONGS_API_URL as string | undefined,
  syncApiUrl: import.meta.env.VITE_SYNC_API_URL as string | undefined,
  /** How often the open app re-reads the sheet. */
  refreshIntervalMs: 5 * 60 * 1000,
}

export const sheetUrl = () => `https://docs.google.com/spreadsheets/d/${SONGLIST.spreadsheetId}/edit`
