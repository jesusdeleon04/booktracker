// Proofreading a writing, all in this device: our rules, then the dictionary. Errors and style apart.
import { errorRules, styleRules } from './rules'
import { spellCheck } from './spell'

export { applyFix, shiftFindings } from './rules'

/** { errors, style } for a text. `personal` is the person's own dictionary; `ignored` are texts the
 *  person chose to ignore in this writing (they do not come back). */
export async function review(text, { personal = [], ignored = [], withDictionary = true } = {}) {
  const rules = errorRules(text)
  const skip = rules.filter((f) => f.confusion).map((f) => [f.start, f.end])
  const dict = withDictionary ? await spellCheck(text, { personal, skip }) : []
  const drop = new Set(ignored)
  const keep = (f) => !drop.has(`${f.category}:${f.text}`)
  const errors = [...rules, ...dict].filter(keep).sort((a, b) => a.start - b.start)
  return { errors, style: styleRules(text).filter(keep) }
}
