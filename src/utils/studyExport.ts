import { editions, type Edition } from '../../shared/editions'
import type { Passage } from '../../shared/scripture'

export function exportLimit(edition: Edition, passage?: Passage) {
  if (!editions[edition].exportText)
    return (
      'PDF rights for ' +
      edition +
      ' Scripture and artwork are unconfirmed. Notes, references and public-domain commentary remain available.'
    )
  if (!passage || (passage.edition ?? 'ESV') !== edition)
    return 'Scripture unavailable. Return to the reader to retry.'
  if (passage.limited || !Number.isInteger(passage.verses) || passage.verses < 1 || passage.verses > 500)
    return 'The passage may be incomplete. Select a shorter passage before exporting Scripture.'
}
