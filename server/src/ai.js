async function callOpenAI({ messages }) {
  const apiKey = process.env.OPENAI_API_KEY
  if (!apiKey) return null

  const baseUrl = process.env.OPENAI_BASE_URL || 'https://api.openai.com/v1'
  const model = process.env.OPENAI_MODEL || 'gpt-4o-mini'

  const res = await fetch(`${baseUrl}/chat/completions`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model,
      messages,
      temperature: 0.3,
    }),
  })

  if (!res.ok) {
    const text = await res.text().catch(() => '')
    throw new Error(`OpenAI error: ${res.status} ${text}`)
  }
  const data = await res.json()
  const content = data?.choices?.[0]?.message?.content
  return content || null
}

function fallbackAIReply({ message, sourceDb, targetDb }) {
  const t = String(message || '').toLowerCase()
  if (t.includes('mysql') && t.includes('postgres')) {
    return 'Для MySQL → PostgreSQL часто нужно учесть: AUTO_INCREMENT → SERIAL/IDENTITY, различия в датах/времени, кодировках, JSON типах. Вставьте ваш DDL — подскажу точнее.'
  }
  if (t.includes('тип')) {
    return 'Частые преобразования: INT→INTEGER/NUMBER, VARCHAR(n)→VARCHAR(n)/VARCHAR2(n), TEXT→CLOB/TEXT, DATETIME→TIMESTAMP/DATE, BOOLEAN→BIT/NUMBER(1).'
  }
  if (t.includes('конверт')) {
    return `Выберите исходную СУБД (${sourceDb || '...'}) и целевую (${targetDb || '...'}), загрузите файл/вставьте DDL и нажмите «Конвертировать». Я помогу объяснить предупреждения и исправить несовместимости.`
  }
  return 'Я помогу с конвертацией схем и типами данных. Напишите, какие СУБД (исходная → целевая) и вставьте фрагмент DDL.'
}

module.exports = { callOpenAI, fallbackAIReply }

