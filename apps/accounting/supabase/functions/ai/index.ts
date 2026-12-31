import Anthropic from '@anthropic-ai/sdk'
import { withSupabase } from '@supabase/server'
import { AiError, AiRequest, DEFAULT_MODEL, explain, run, type Problem } from './core.ts'

const STATUS: Record<Problem, number> = { bad_request: 400, limit: 429, busy: 503, ai_off: 503, unreadable: 422 }
const fail = (problem: Problem, message: string) => Response.json({ error: problem, message }, { status: STATUS[problem] })

export default {
  fetch: withSupabase({ auth: 'user' }, async (req, ctx) => {
    if (req.method !== 'POST') return fail('bad_request', 'Use POST.')
    const key = Deno.env.get('ANTHROPIC_API_KEY')
    const body = await req.json().catch(() => null)

    const owner = ctx.userClaims!.id
    const { data: profile } = await ctx.supabaseAdmin.from('profiles').select('id').eq('id', owner).maybeSingle()
    if (!profile) return Response.json({ error: 'no_access', message: 'This login has no access.' }, { status: 403 })

    if (body?.action === 'status') return Response.json({ on: !!key })
    const request = AiRequest.safeParse(body)
    if (!request.success) return fail('bad_request', 'The app sent something the AI cannot use.')
    if (!key) return fail('ai_off', 'AI is not switched on yet.')

    const limit = Number(Deno.env.get('AI_DAILY_LIMIT')) || 100
    const { data: allowed, error } = await ctx.supabaseAdmin.rpc('use_ai', { p_owner: owner, p_limit: limit })
    if (error) {
      console.error('use_ai', error.message)
      return fail('busy', 'The AI did not answer. Try again in a minute.')
    }
    if (!allowed) return fail('limit', `You have used all ${limit} AI requests for today. They start again at midnight.`)

    try {
      const client = new Anthropic({ apiKey: key, timeout: 60_000, maxRetries: 1 })
      return Response.json(await run({ client, model: Deno.env.get('AI_MODEL') || DEFAULT_MODEL }, request.data))
    } catch (e) {
      const known = e instanceof AiError ? e : explain(e)
      // The error's own text may hold receipt contents, so only its kind is logged.
      console.error('ai', request.data.action, known.problem, e instanceof Error ? e.name : '')
      return fail(known.problem, known.message)
    }
  }),
}
