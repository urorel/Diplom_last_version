function normalizeIdentifier(id) {
  return String(id || '')
    .trim()
    .replace(/^"(.+)"$/, '$1')
    .replace(/`/g, '')
}

/**
 * Very small SQL DDL parser for demo purposes:
 * - CREATE TABLE name (col type [constraints], ..., table constraints...)
 * - PRIMARY KEY / UNIQUE / REFERENCES (basic)
 *
 * Returns a neutral schema model:
 * { tables: [{ name, columns:[{name,type,nullable,default}], primaryKey:[col], uniques:[[cols]], foreignKeys:[{columns,refTable,refColumns}] }]}
 */
function parseDDL(sqlText) {
  const sql = String(sqlText || '')
  const cleaned = sql
    .replace(/--.*$/gm, '')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .trim()

  const tables = []
  const createTableRe = /CREATE\s+TABLE\s+(IF\s+NOT\s+EXISTS\s+)?([^\s(]+)\s*\(([\s\S]*?)\)\s*;?/gi

  let match
  while ((match = createTableRe.exec(cleaned))) {
    const rawName = match[2]
    const body = match[3]
    const tableName = normalizeIdentifier(rawName)

    const cols = []
    const primaryKey = []
    const uniques = []
    const foreignKeys = []

    // Split by commas on top-level (naive but ok for simple DDL)
    const parts = body
      .split(/,(?![^(]*\))/g)
      .map((p) => p.trim())
      .filter(Boolean)

    for (const part of parts) {
      const p = part.replace(/\s+/g, ' ').trim()

      // Table-level primary key
      const pkM = p.match(/^PRIMARY KEY\s*\((.+)\)$/i)
      if (pkM) {
        pkM[1]
          .split(',')
          .map((x) => normalizeIdentifier(x))
          .filter(Boolean)
          .forEach((c) => primaryKey.push(c))
        continue
      }

      // Table-level unique
      const uqM = p.match(/^UNIQUE\s*\((.+)\)$/i)
      if (uqM) {
        const colsList = uqM[1]
          .split(',')
          .map((x) => normalizeIdentifier(x))
          .filter(Boolean)
        if (colsList.length) uniques.push(colsList)
        continue
      }

      // Table-level foreign key
      const fkM = p.match(/^FOREIGN KEY\s*\((.+?)\)\s*REFERENCES\s+([^\s(]+)\s*\((.+?)\)/i)
      if (fkM) {
        foreignKeys.push({
          columns: fkM[1].split(',').map(normalizeIdentifier).filter(Boolean),
          refTable: normalizeIdentifier(fkM[2]),
          refColumns: fkM[3].split(',').map(normalizeIdentifier).filter(Boolean),
        })
        continue
      }

      // Column definition
      const colM = p.match(/^([^\s]+)\s+(.+)$/)
      if (!colM) continue
      const colName = normalizeIdentifier(colM[1])
      const rest = colM[2]

      // Type is first token or token+paren block (e.g., varchar(255), numeric(10,2))
      const typeM = rest.match(/^([a-zA-Z0-9_]+(\s*\([^)]+\))?)/)
      const colType = typeM ? typeM[1].trim() : 'text'

      const nullable = !/\bNOT NULL\b/i.test(rest)
      const defM = rest.match(/\bDEFAULT\b\s+(.+)$/i)
      const defVal = defM ? defM[1].trim() : null

      if (/\bPRIMARY KEY\b/i.test(rest)) primaryKey.push(colName)
      const inlineUq = /\bUNIQUE\b/i.test(rest)
      if (inlineUq) uniques.push([colName])

      const inlineFk = rest.match(/\bREFERENCES\s+([^\s(]+)\s*\((.+?)\)/i)
      if (inlineFk) {
        foreignKeys.push({
          columns: [colName],
          refTable: normalizeIdentifier(inlineFk[1]),
          refColumns: inlineFk[2].split(',').map(normalizeIdentifier).filter(Boolean),
        })
      }

      cols.push({ name: colName, type: colType, nullable, default: defVal })
    }

    tables.push({
      name: tableName,
      columns: cols,
      primaryKey: Array.from(new Set(primaryKey)),
      uniques,
      foreignKeys,
    })
  }

  return { tables }
}

module.exports = { parseDDL }

