import type { Table } from './repo'

export const TABLES: Record<Table, { name: string; columns: string; conflict: string }> = {
  clients: { name: 'clients', conflict: 'id', columns: 'id,name,kind,contact,email,phone,tax_number,vat_number,vat_registered,year_end,age,notes,archived,created_at' },
  docs: { name: 'documents', conflict: 'id', columns: 'id,client_id,title,requested_on,due_on,received_on,file_path' },
  txs: { name: 'transactions', conflict: 'id', columns: 'id,client_id,date,description,type,amount,vat,treatment,category,category_source,confidence,source,items,file_path,created_at' },
  returns: { name: 'tax_returns', conflict: 'id', columns: 'id,client_id,type,period,due_on,status,amount,workings,ready_on,filed_on' },
  reconciliations: { name: 'reconciliations', conflict: 'client_id,quarter', columns: 'id,client_id,quarter,opening,statement' },
  reminders: { name: 'reminders', conflict: 'id', columns: 'id,client_id,channel,message,sent_at' },
}

const snake = (s: string) => s.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`)
const camel = (s: string) => s.replace(/_([a-z])/g, (_, c: string) => c.toUpperCase())
const rename = (o: object, f: (key: string) => string) => Object.fromEntries(Object.entries(o).map(([k, v]) => [f(k), v]))
export const toRow = (o: object): Record<string, unknown> => rename(o, snake)
export const fromRow = <T>(o: object): T => rename(o, camel) as T
