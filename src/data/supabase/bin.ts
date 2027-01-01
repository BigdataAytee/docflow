/**
 * The Bin, the activity record and who is in the business, over an account.
 *
 * All read from here and written by the database (0045): a row deleted by any
 * route is in the Bin because a trigger put it there. Until that has been run
 * on a database, `list` says it cannot be read and everything else is as it was.
 */
import type { SupabaseClient } from '@supabase/supabase-js'

import { type ActivityEntry, type BinEntry, type BinRepository, type PeopleRepository, type Person, RepositoryError, isOver } from '../repositories'
import type { Row } from './rows'

const MOST = 1000
const text = (value: unknown): string => (typeof value === 'string' ? value : '')
const given = <K extends string>(name: K, value: unknown): { readonly [N in K]?: string } => (text(value) === '' ? {} : ({ [name]: value } as { [N in K]: string }))
const sure = (what: string, error: { readonly message: string } | null): void => {
  if (error !== null) throw new RepositoryError(`${what}: ${error.message}`)
}

/** The pictures of a request stay while it can be put back, and go with it. */
async function letGo(db: SupabaseClient, discard: (id: string) => Promise<void>, oldOnly: boolean): Promise<void> {
  const { data, error } = await db.rpc('empty_bin', { p_old_only: oldOnly })
  sure('Could not empty the Bin', error)
  for (const id of (data as string[] | null) ?? []) await discard(id).catch((cause: unknown) => console.warn('A picture was left behind:', cause))
}

export function createBinRepository(db: SupabaseClient, discard: (id: string) => Promise<void>): BinRepository {
  return {
    async list(companyId) {
      const { data, error } = await db.from('bin').select('record_id, kind, name, sort, deleted_at, deleted_by_name').eq('company_id', companyId).order('deleted_at', { ascending: false }).limit(MOST)
      sure('Could not read the Bin', error)
      const all = ((data ?? []) as Row[]).map(
        (row): BinEntry => ({
          id: text(row['record_id']), kind: row['kind'] as BinEntry['kind'], name: text(row['name']), deletedAt: text(row['deleted_at']),
          ...given('sort', row['sort']), ...given('by', row['deleted_by_name']),
        }),
      )
      if (all.some(({ deletedAt }) => isOver(deletedAt))) void letGo(db, discard, true).catch((cause: unknown) => console.warn('The Bin was not cleared:', cause))
      return all.filter(({ deletedAt }) => !isOver(deletedAt))
    },
    async restore(_companyId, id) {
      const { error } = await db.rpc('restore_from_bin', { p_record: id })
      sure('Could not put it back', error)
    },
    empty: () => letGo(db, discard, false),
    async activity(companyId) {
      const { data, error } = await db.from('activity').select('*').eq('company_id', companyId).order('at', { ascending: false }).limit(MOST)
      sure('Could not read the activity', error)
      return ((data ?? []) as Row[]).map(
        (row): ActivityEntry => ({
          id: text(row['id']), at: text(row['at']), action: row['action'] as ActivityEntry['action'], kind: row['kind'] as ActivityEntry['kind'], name: text(row['name']),
          ...given('sort', row['sort']), ...given('recordId', row['record_id']), ...given('reason', row['reason']), ...given('by', row['who_name']),
        }),
      )
    },
  }
}

export function createPeopleRepository(db: SupabaseClient): PeopleRepository {
  return {
    async list(companyId) {
      const [{ data, error }, session] = await Promise.all([db.from('users').select('id, role, display_name, email').eq('company_id', companyId), db.auth.getSession()])
      sure('Could not read the people', error)
      const me = session.data.session?.user.id
      return ((data ?? []) as Row[]).map(
        (row): Person => ({ id: text(row['id']), name: text(row['display_name']) || text(row['email']), role: row['role'] === 'staff' ? 'staff' : 'owner', isMe: row['id'] === me, ...given('email', row['email']) }),
      )
    },
    async asked(companyId) {
      const { data, error } = await db.from('staff_invites').select('email').eq('company_id', companyId).order('at')
      sure('Could not read who was asked in', error)
      return ((data ?? []) as Row[]).map((row) => text(row['email']))
    },
    async setRole(id, role) {
      const { error } = await db.rpc('set_role', { p_user: id, p_role: role })
      sure('Could not change the role', error)
    },
    async ask(email, isWanted) {
      const { error } = await db.rpc('invite_staff', { p_email: email, p_in: isWanted })
      sure(isWanted ? 'Could not add them' : 'Could not take them off', error)
    },
  }
}
