/** The longest note the server keeps on a transaction. */
export const NOTE_MAX = 200

/** A multi-line note on one line, its lines joined with " · ", for rows with room for one. */
export const noteOneLine = (note: string): string =>
  note
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .join(' · ')
