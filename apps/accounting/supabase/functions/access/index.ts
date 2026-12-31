// Joining with an invite code, resetting a password with a reset code, and making those codes.
import { withSupabase } from '@supabase/server'

const ALPHABET = 'ABCDEFGHJKMNPQRSTVWXYZ23456789'
const fail = (message: string, status = 400) => Response.json({ error: 'refused', message }, { status })
const text = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '')
const isEmail = (s: string) => s.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s)

function newCode(): string {
  let code = ''
  while (code.length < 16) {
    for (const b of crypto.getRandomValues(new Uint8Array(32))) {
      // Bytes past the last full run of the alphabet are skipped, so every letter is equally likely.
      if (b < 240 && code.length < 16) code += ALPHABET[b % ALPHABET.length]
    }
  }
  return code.match(/.{4}/g)!.join('-')
}

async function hash(code: string): Promise<string> {
  const clean = code.toUpperCase().replace(/[^A-Z0-9]/g, '')
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(clean))
  return [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

function passwordProblem(p: unknown): string | null {
  if (typeof p !== 'string' || p.length < 10) return 'Use a password of at least 10 characters.'
  if (new TextEncoder().encode(p).length > 72) return 'That password is too long.'
  return null
}

export default {
  fetch: withSupabase({ auth: ['user', 'publishable'] }, async (req, ctx) => {
    if (req.method !== 'POST') return fail('Use POST.', 405)
    const body = await req.json().catch(() => null)
    if (!body || typeof body !== 'object') return fail('Nothing was sent.')
    const db = ctx.supabaseAdmin

    /** Takes the code in one step, so two people using it at once cannot both succeed. */
    const claim = async (kinds: string[]) => {
      const now = new Date().toISOString()
      const { data } = await db.from('invites').update({ used_at: now })
        .eq('code_hash', await hash(text(body.code, 60))).is('used_at', null).gt('expires_at', now).in('kind', kinds)
        .select('id, kind, for_user').maybeSingle()
      return data
    }
    const release = (id: string) => db.from('invites').update({ used_at: null }).eq('id', id)

    if (body.action === 'join') {
      const email = text(body.email, 300).toLowerCase()
      const fullName = text(body.fullName, 120)
      if (!isEmail(email)) return fail('Enter a valid email address.')
      if (!fullName) return fail('Enter your name.')
      const weak = passwordProblem(body.password)
      if (weak) return fail(weak)
      const invite = await claim(['invite', 'owner_invite'])
      if (!invite) return fail('That invite code is not valid, was already used, or has expired.', 403)

      const { data, error } = await db.auth.admin.createUser({ email, password: body.password, email_confirm: true })
      if (error || !data.user) {
        await release(invite.id)
        return error?.code === 'email_exists' ? fail('There is already an account with that email. Sign in instead.', 409) : fail(error?.code === 'weak_password' ? 'Choose a stronger password.' : 'The account could not be made. Try again.', 400)
      }
      const id = data.user.id
      const made = await db.from('profiles').insert({ id, full_name: fullName, role: text(body.role, 120) || 'Accountant', firm: text(body.firm, 160), is_owner: invite.kind === 'owner_invite' })
      if (made.error) {
        console.error('profile', made.error.message)
        await db.auth.admin.deleteUser(id)
        await release(invite.id)
        return fail('The account could not be made. Try again.', 500)
      }
      await db.from('invites').update({ used_by: id }).eq('id', invite.id)
      return Response.json({ ok: true })
    }

    if (body.action === 'reset') {
      const weak = passwordProblem(body.password)
      if (weak) return fail(weak)
      const invite = await claim(['reset'])
      if (!invite?.for_user) return fail('That reset code is not valid, was already used, or has expired.', 403)
      const { error } = await db.auth.admin.updateUserById(invite.for_user, { password: body.password })
      if (error) {
        await release(invite.id)
        return fail(error.code === 'weak_password' ? 'Choose a stronger password.' : 'The password could not be changed. Try again.')
      }
      await db.from('invites').update({ used_by: invite.for_user }).eq('id', invite.id)
      return Response.json({ ok: true })
    }

    // Everything below is for the owner only.
    const caller = ctx.authMode === 'user' ? ctx.userClaims?.id : undefined
    if (!caller) return fail('Sign in first.', 401)
    const { data: me } = await db.from('profiles').select('is_owner').eq('id', caller).maybeSingle()
    if (!me?.is_owner) return fail('Only the owner can do that.', 403)

    if (body.action === 'team') {
      const [people, users, codes] = await Promise.all([
        db.from('profiles').select('id, full_name, firm, is_owner, created_at').order('created_at'),
        db.auth.admin.listUsers({ perPage: 1000 }),
        db.from('invites').select('id, kind, label, expires_at').is('used_at', null).gt('expires_at', new Date().toISOString()).order('created_at'),
      ])
      if (people.error || users.error || codes.error) return fail('The team could not be loaded. Try again.', 500)
      const emails = new Map(users.data.users.map((u) => [u.id, u.email ?? '']))
      return Response.json({
        people: people.data.map((p) => ({ id: p.id, fullName: p.full_name, firm: p.firm, isOwner: p.is_owner, email: emails.get(p.id) ?? '' })),
        codes: codes.data.map((c) => ({ id: c.id, kind: c.kind, label: c.label, expiresAt: c.expires_at })),
      })
    }

    if (body.action === 'create_code') {
      const reset = body.kind === 'reset'
      let label = text(body.label, 200)
      if (reset) {
        const { data: person } = await db.from('profiles').select('full_name').eq('id', text(body.userId, 40)).maybeSingle()
        if (!person) return fail('That person was not found.', 404)
        label = person.full_name
      }
      const code = newCode()
      const expires = new Date(Date.now() + (reset ? 2 : 14) * 86_400_000).toISOString()
      const { error } = await db.from('invites').insert({ code_hash: await hash(code), kind: reset ? 'reset' : 'invite', label, for_user: reset ? body.userId : null, created_by: caller, expires_at: expires })
      if (error) return fail('The code could not be made. Try again.', 500)
      return Response.json({ code, expiresAt: expires })
    }

    if (body.action === 'cancel_code') {
      const { error } = await db.from('invites').delete().eq('id', text(body.id, 40)).is('used_at', null)
      return error ? fail('The code could not be cancelled. Try again.', 500) : Response.json({ ok: true })
    }
    return fail('Unknown action.')
  }),
}
