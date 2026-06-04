const TYPE_MAP = {
  // Very small cross-db mapping (extend later)
  postgresql: {
    mysql: {
      'INTEGER': 'INT',
      'INT': 'INT',
      'BIGINT': 'BIGINT',
      'TEXT': 'TEXT',
      'VARCHAR': 'VARCHAR',
      'VARCHAR2': 'VARCHAR',
      'NUMERIC': 'DECIMAL',
      'DECIMAL': 'DECIMAL',
      'TIMESTAMP': 'DATETIME',
      'DATE': 'DATE',
      'BOOLEAN': 'TINYINT(1)',
      'JSON': 'JSON',
    },
    oracle: {
      'INTEGER': 'NUMBER(10)',
      'INT': 'NUMBER(10)',
      'BIGINT': 'NUMBER(19)',
      'TEXT': 'CLOB',
      'VARCHAR': 'VARCHAR2',
      'NUMERIC': 'NUMBER',
      'DECIMAL': 'NUMBER',
      'TIMESTAMP': 'TIMESTAMP',
      'DATE': 'DATE',
      'BOOLEAN': 'NUMBER(1)',
      'JSON': 'CLOB',
    },
    mssql: {
      'INTEGER': 'INT',
      'INT': 'INT',
      'BIGINT': 'BIGINT',
      'TEXT': 'NVARCHAR(MAX)',
      'VARCHAR': 'NVARCHAR',
      'NUMERIC': 'DECIMAL',
      'DECIMAL': 'DECIMAL',
      'TIMESTAMP': 'DATETIME2',
      'DATE': 'DATE',
      'BOOLEAN': 'BIT',
      'JSON': 'NVARCHAR(MAX)',
    },
    sqlite: {
      'INTEGER': 'INTEGER',
      'INT': 'INTEGER',
      'BIGINT': 'INTEGER',
      'TEXT': 'TEXT',
      'VARCHAR': 'TEXT',
      'NUMERIC': 'NUMERIC',
      'DECIMAL': 'NUMERIC',
      'TIMESTAMP': 'TEXT',
      'DATE': 'TEXT',
      'BOOLEAN': 'INTEGER',
      'JSON': 'TEXT',
    },
    cockroach: {
      'INTEGER': 'INT4',
      'INT': 'INT4',
      'BIGINT': 'INT8',
      'TEXT': 'STRING',
      'VARCHAR': 'STRING',
      'NUMERIC': 'DECIMAL',
      'DECIMAL': 'DECIMAL',
      'TIMESTAMP': 'TIMESTAMPTZ',
      'DATE': 'DATE',
      'BOOLEAN': 'BOOL',
      'JSON': 'JSONB',
    },
  },
}

function baseType(type) {
  const t = String(type || '').trim().toUpperCase()
  // keep first word, ignore size for mapping, but preserve size later if compatible
  const word = t.split(/\s+/)[0]
  // normalize common
  if (word.startsWith('VARCHAR')) return 'VARCHAR'
  if (word === 'VARCHAR2') return 'VARCHAR2'
  if (word === 'INT') return 'INT'
  if (word === 'INTEGER') return 'INTEGER'
  if (word === 'BIGINT') return 'BIGINT'
  if (word === 'NUMERIC') return 'NUMERIC'
  if (word === 'DECIMAL') return 'DECIMAL'
  if (word === 'TIMESTAMP') return 'TIMESTAMP'
  if (word === 'DATETIME') return 'TIMESTAMP'
  if (word === 'DATE') return 'DATE'
  if (word === 'BOOL' || word === 'BOOLEAN') return 'BOOLEAN'
  if (word === 'JSON' || word === 'JSONB') return 'JSON'
  if (word === 'TEXT' || word === 'CLOB') return 'TEXT'
  return word
}

function mapType(fromDb, toDb, type) {
  if (fromDb === toDb) return type
  // Map through a neutral "postgresql-ish" base types for demo simplicity.
  // If source isn't postgres, we still try to map based on baseType.
  const neutral = baseType(type)
  const map = TYPE_MAP.postgresql?.[toDb] || {}
  const mapped = map[neutral] || neutral

  // Preserve varchar(n) where possible
  const sizeM = String(type || '').match(/\(\s*([0-9]+)\s*\)/)
  if (sizeM && /VARCHAR|NVARCHAR|VARCHAR2/i.test(mapped)) {
    return mapped + '(' + sizeM[1] + ')'
  }
  return mapped
}

function schemaToDDL(schema, sourceDb, targetDb) {
  const lines = []
  for (const t of schema.tables || []) {
    lines.push(`CREATE TABLE ${t.name} (`)
    const colLines = []
    for (const c of t.columns || []) {
      const mappedType = mapType(sourceDb, targetDb, c.type)
      const nullStr = c.nullable ? '' : ' NOT NULL'
      const defStr = c.default ? ` DEFAULT ${c.default}` : ''
      colLines.push(`  ${c.name} ${mappedType}${defStr}${nullStr}`)
    }
    if (t.primaryKey && t.primaryKey.length) {
      colLines.push(`  PRIMARY KEY (${t.primaryKey.join(', ')})`)
    }
    for (const uq of t.uniques || []) {
      if (uq && uq.length) colLines.push(`  UNIQUE (${uq.join(', ')})`)
    }
    for (const fk of t.foreignKeys || []) {
      if (fk.columns?.length && fk.refTable && fk.refColumns?.length) {
        colLines.push(`  FOREIGN KEY (${fk.columns.join(', ')}) REFERENCES ${fk.refTable} (${fk.refColumns.join(', ')})`)
      }
    }
    lines.push(colLines.join(',\n'))
    lines.push(');')
    lines.push('')
  }
  return lines.join('\n').trim()
}

function toMermaidER(schema, title = 'Schema') {
  const lines = ['erDiagram']
  for (const t of schema.tables || []) {
    lines.push(`  ${safeMermaidId(t.name)} {`)
    for (const c of t.columns || []) {
      const type = baseType(c.type).toLowerCase()
      const pk = (t.primaryKey || []).includes(c.name) ? ' PK' : ''
      lines.push(`    ${type} ${safeMermaidId(c.name)}${pk}`)
    }
    lines.push('  }')
  }
  // relationships
  for (const t of schema.tables || []) {
    for (const fk of t.foreignKeys || []) {
      if (!fk.refTable) continue
      lines.push(`  ${safeMermaidId(t.name)} }o--|| ${safeMermaidId(fk.refTable)} : \"FK\"`)
    }
  }
  return lines.join('\n')
}

function safeMermaidId(s) {
  return String(s || '')
    .replace(/[^a-zA-Z0-9_]/g, '_')
    .replace(/^([0-9])/, '_$1')
}

function integrityCheck(schema) {
  const issues = []
  const tablesByName = new Map()
  for (const t of schema.tables || []) tablesByName.set(String(t.name), t)

  for (const t of schema.tables || []) {
    if (!t.columns?.length) issues.push({ level: 'warn', table: t.name, message: 'Таблица без колонок' })
    if (!t.primaryKey?.length) issues.push({ level: 'warn', table: t.name, message: 'Нет PRIMARY KEY' })

    for (const fk of t.foreignKeys || []) {
      const ref = tablesByName.get(String(fk.refTable))
      if (!ref) {
        issues.push({ level: 'error', table: t.name, message: `FK ссылается на несуществующую таблицу: ${fk.refTable}` })
        continue
      }
      if ((fk.columns || []).length !== (fk.refColumns || []).length) {
        issues.push({ level: 'error', table: t.name, message: `FK имеет разное число колонок и ref колонок (${fk.columns?.length} vs ${fk.refColumns?.length})` })
      }
      for (const rc of fk.refColumns || []) {
        const exists = (ref.columns || []).some((c) => c.name === rc)
        if (!exists) issues.push({ level: 'error', table: t.name, message: `FK ссылается на неизвестную колонку: ${fk.refTable}.${rc}` })
      }
    }
  }

  return { ok: !issues.some((i) => i.level === 'error'), issues }
}

module.exports = { schemaToDDL, toMermaidER, integrityCheck, mapType }

