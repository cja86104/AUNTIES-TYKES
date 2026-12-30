/**
 * Keeps the store in step with the database when several refreshes and writes
 * overlap. Two things used to put old data back on screen for a moment: a slow
 * read that began first and finished last, and a read that began before a write
 * and finished after it. Import-free, so it can be tested on its own.
 */
export interface Refresher {
  /**
   * Reads everything and applies it, unless a newer read got there first. A read
   * that a write overlapped is thrown away and taken again. `evenIfWriting`
   * skips that, for a write that failed and is putting the real data back
   * before it reports: waiting for itself would never end.
   */
  refresh: (options?: { evenIfWriting?: boolean }) => Promise<void>
  /** Registers a write that is on its way. Returns the same promise. */
  track: <T>(write: Promise<T>) => Promise<T>
  /** Signed out: whatever is still being read belongs to someone else now. */
  forget: () => void
}

/** Under steady writing, show what was read rather than nothing. Each write brings its own refresh. */
const MAX_TRIES = 3

export function createRefresher<T>(read: () => Promise<T>, apply: (data: T) => void): Refresher {
  const writing = new Set<Promise<unknown>>()
  let writes = 0
  let reads = 0
  let applied = 0
  let sessions = 0

  return {
    refresh: async ({ evenIfWriting = false } = {}) => {
      const session = sessions
      for (let tries = 1; ; tries += 1) {
        if (!evenIfWriting) await Promise.allSettled(writing)
        if (session !== sessions) return
        const turn = (reads += 1)
        const writesBefore = writes
        const data = await read()
        if (session !== sessions || turn < applied) return
        if (!evenIfWriting && writes !== writesBefore && tries < MAX_TRIES) continue
        applied = turn
        apply(data)
        return
      }
    },
    track: (write) => {
      writes += 1
      writing.add(write)
      const done = () => writing.delete(write)
      write.then(done, done)
      return write
    },
    forget: () => {
      sessions += 1
    },
  }
}
