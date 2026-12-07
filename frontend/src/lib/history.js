// Undo and redo for the sheet. The browser's own undo forgets everything the app changes for the writer
// (a picture inserted, a correction accepted, «Reemplazar todo», a version restored); this one keeps them.
//
// Typing is grouped: keys pressed close together undo together, like a word or a short phrase. Anything
// else (a replacement, an insertion) is a step of its own.

const PAUSE = 1200 // ms without typing that closes a group
const LONGEST = 6000 // a group never lasts longer than this
export const LIMIT = 300

export function createHistory({ now = () => Date.now(), limit = LIMIT } = {}) {
  let past = [] // [{ content, caret }]: what the text was before each step
  let future = []
  let lastAt = 0
  let groupAt = 0
  let typingGroup = false

  return {
    /** Before a change: `content` and `caret` as they were. `typing` lets it join the step before. */
    record(content, caret, { typing = false } = {}) {
      const t = now()
      const join = typing && typingGroup && t - lastAt < PAUSE && t - groupAt < LONGEST
      if (!join) {
        if (past.length && past[past.length - 1].content === content) {
          // nothing changed since the last step began: keep it
        } else {
          past.push({ content, caret })
          if (past.length > limit) past = past.slice(past.length - limit)
        }
        groupAt = t
      }
      future = []
      lastAt = t
      typingGroup = typing
    },
    /** Returns the step to go back to ({ content, caret }) or null; `current` goes to the redo list. */
    undo(current, caret) {
      while (past.length && past[past.length - 1].content === current) past.pop()
      const prev = past.pop()
      if (!prev) return null
      future.push({ content: current, caret })
      typingGroup = false
      return prev
    },
    redo(current, caret) {
      const next = future.pop()
      if (!next) return null
      past.push({ content: current, caret })
      typingGroup = false
      return next
    },
    /** A new writing (or the same one loaded again): nothing to undo. */
    reset() {
      past = []
      future = []
      typingGroup = false
    },
    get canUndo() {
      return past.length > 0
    },
    get canRedo() {
      return future.length > 0
    },
  }
}
