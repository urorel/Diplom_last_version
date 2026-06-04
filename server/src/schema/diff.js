const { diffLines } = require('diff')

function schemaDiffReport(sourceSql, targetSql) {
  const parts = diffLines(String(sourceSql || ''), String(targetSql || ''))
  const added = parts.filter((p) => p.added).reduce((n, p) => n + p.count, 0)
  const removed = parts.filter((p) => p.removed).reduce((n, p) => n + p.count, 0)
  const unchanged = parts.filter((p) => !p.added && !p.removed).reduce((n, p) => n + p.count, 0)

  return {
    summary: { addedLines: added, removedLines: removed, unchangedLines: unchanged },
    parts: parts.map((p) => ({ added: !!p.added, removed: !!p.removed, value: p.value })),
  }
}

module.exports = { schemaDiffReport }

