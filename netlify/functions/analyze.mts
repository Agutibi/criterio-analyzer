import type { Context } from '@netlify/functions'
import Anthropic from '@anthropic-ai/sdk'

const anthropic = new Anthropic()

const LEVELS = [
  { max: 25, label: 'Arcilla en bruto' },
  { max: 50, label: 'Primer molde' },
  { max: 70, label: 'Pieza funcional' },
  { max: 85, label: 'Pieza afinada' },
  { max: 101, label: 'Pieza cocida' },
]

function getLevel(score: number): string {
  return LEVELS.find(l => score < l.max)?.label ?? 'Pieza cocida'
}

export default async (req: Request, _context: Context) => {
  if (req.method !== 'POST') {
    return new Response('Method Not Allowed', { status: 405 })
  }

  let body: {
    name: string
    email: string
    projectType: string
    description: string
    fileContent: string
  }

  try {
    body = await req.json()
  } catch {
    return Response.json({ error: 'Invalid JSON body' }, { status: 400 })
  }

  const { name, email, projectType, description, fileContent } = body

  if (!name || !email || !fileContent) {
    return Response.json({ error: 'Faltan campos requeridos' }, { status: 400 })
  }

  const contentPreview = fileContent.slice(0, 8000)

  const prompt = `Eres un experto evaluador de contenido generado con IA, usando el método C.R.I.T.E.R.I.O.

Analiza el siguiente contenido y puntúa del 0 al 10 cada criterio:
- Claridad: ¿Se entiende bien el mensaje principal?
- Relevancia: ¿Es pertinente y útil para el objetivo declarado?
- Información: ¿Es verificable y factualmente sólido? ¿Evita alucinaciones?
- Tono: ¿Suena natural, humano y apropiado para la audiencia?
- Estructura: ¿Está bien organizado y fluye correctamente?
- Riesgos: ¿Hay problemas, errores o riesgos? (10 = sin riesgos, 0 = muchos problemas)
- Iteración: ¿Puede mejorar con más iteraciones o refinamiento?
- Optimización: ¿Puede sistematizarse en prompts reutilizables?

Tipo de contenido: ${projectType}
${description ? `Contexto adicional: ${description}` : ''}

Contenido a analizar:
---
${contentPreview}
---

Responde ÚNICAMENTE con JSON válido, sin texto adicional:
{
  "scores": {
    "Claridad": <número entero 0-10>,
    "Relevancia": <número entero 0-10>,
    "Información": <número entero 0-10>,
    "Tono": <número entero 0-10>,
    "Estructura": <número entero 0-10>,
    "Riesgos": <número entero 0-10>,
    "Iteración": <número entero 0-10>,
    "Optimización": <número entero 0-10>
  },
  "total": <número entero 0-100 representando la madurez general del contenido>,
  "recommendations": [
    "<recomendación específica y accionable 1>",
    "<recomendación específica y accionable 2>",
    "<recomendación específica y accionable 3>",
    "<recomendación específica y accionable 4>"
  ]
}`

  try {
    const message = await anthropic.messages.create({
      model: 'claude-haiku-4-5',
      max_tokens: 1024,
      messages: [{ role: 'user', content: prompt }],
    })

    const responseText =
      message.content[0].type === 'text' ? message.content[0].text : ''

    let parsed: {
      scores: Record<string, number>
      total: number
      recommendations: string[]
    }

    try {
      parsed = JSON.parse(responseText)
    } catch {
      const jsonMatch = responseText.match(/\{[\s\S]*\}/)
      if (!jsonMatch) {
        throw new Error('Failed to parse AI response as JSON')
      }
      parsed = JSON.parse(jsonMatch[0])
    }

    return Response.json({
      name,
      email,
      total: Math.max(0, Math.min(100, Math.round(parsed.total))),
      level: getLevel(parsed.total),
      scores: parsed.scores,
      recommendations: parsed.recommendations,
    })
  } catch (error) {
    console.error('Analysis error:', error)
    return Response.json(
      { error: 'Error en el análisis. Por favor inténtalo de nuevo.' },
      { status: 500 },
    )
  }
}

export const config = {
  path: '/api/analyze',
}
