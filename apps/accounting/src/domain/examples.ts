import { addDays, addMonths, daysInMonth, iso, lastWeekday, monthOf, quarterOf, taxYearOf, type IsoDate } from '../lib/dates'
import type { Cents } from '../lib/money'
import { defaultVat, reconcile } from './books'
import { lastMonths } from './dashboard'
import { emptyDataset, type Client, type ClientKind, type Dataset, type ReturnStatus, type ReturnType, type Tx } from './types'

// A made-up practice. Names, numbers and amounts are invented. The same day always gives the same data.

function random(seed: number) {
  let s = seed
  return () => {
    s = (s + 0x6d2b79f5) | 0
    let t = Math.imul(s ^ (s >>> 15), 1 | s)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const NAMES: [string, ClientKind, string][] = [
  ['Noor Textiles', 'company', 'Yusuf Noor'], ['Rafay Traders', 'sbc', 'Rafay Khan'], ['Dlamini & Sons', 'company', 'Sipho Dlamini'], ['Sky Motors', 'company', 'Johan Botha'],
  ['Karoo Coffee Roasters', 'sbc', 'Anri Visser'], ['Umhlanga Dental', 'company', 'Priya Naidoo'], ['Protea Plumbing', 'turnover', 'Pieter Nel'], ['Bo-Kaap Bakery', 'sbc', 'Fatima Davids'],
  ['Highveld Logistics', 'company', 'Thabo Mokoena'], ['Lerato Designs', 'sole_prop', 'Lerato Molefe'], ['Cape Fynbos Tours', 'sbc', 'Michelle Adams'], ['Zulu Electrical', 'turnover', 'Bongani Zulu'],
  ['Pillay Pharmacy', 'company', 'Kavitha Pillay'], ['Jozi Print House', 'sbc', 'Neo Khumalo'], ['Garden Route Guesthouse', 'sole_prop', 'Elsabe Venter'], ['Mahlangu Catering', 'turnover', 'Grace Mahlangu'],
  ['Blue Crane Consulting', 'company', 'David Fourie'], ['Nkosi Family Trust', 'trust', 'Zanele Nkosi'], ['Table Bay Fisheries', 'company', 'Ashraf Jacobs'], ['Sunrise Nursery School', 'sole_prop', 'Nomsa Sithole'],
  ['Vaal Steel Works', 'company', 'Hennie Kruger'], ['Ismail Hardware', 'sbc', 'Imraan Ismail'], ['Kruger Park Transfers', 'sbc', 'Tshepo Baloyi'], ['Winelands Events', 'sbc', 'Chantal du Toit'],
  ['Ndlovu Transport', 'company', 'Mandla Ndlovu'], ['Dr A Govender', 'individual', 'Anesh Govender'], ['Stellen Software', 'company', 'Riaan Steyn'], ['Mthembu Beauty Studio', 'turnover', 'Ayanda Mthembu'],
  ['Coastal Security', 'company', 'Craig Peters'], ['Patel Spices', 'sbc', 'Nisha Patel'], ['Limpopo Citrus', 'company', 'Willem Marais'], ['T Radebe', 'individual', 'Thandi Radebe'],
  ['Mzansi Fitness', 'sbc', 'Lwazi Cele'], ['Oosthuizen Attorneys', 'company', 'Marius Oosthuizen'], ['Soweto Sound Hire', 'turnover', 'Kagiso Modise'], ['Hartbees Boat Club', 'company', 'Louise Smit'],
  ['Moosa Auto Parts', 'sbc', 'Bilal Moosa'], ['Free State Grain', 'company', 'Gert Pretorius'], ['Maseko Construction', 'company', 'Vusi Maseko'], ['Atlantic Surf Shop', 'sole_prop', 'Ryan Hendricks'],
  ['Khoza Cleaning', 'turnover', 'Precious Khoza'], ['Paarl Paper Co', 'company', 'Annelie Rossouw'], ['S van Wyk', 'individual', 'Susan van Wyk'], ['Durban Spice Route', 'sbc', 'Rajesh Maharaj'],
  ['Tshwane Tutors', 'sole_prop', 'Palesa Mabaso'], ['Midrand Medical Supplies', 'company', 'Farhana Essop'], ['Eastern Cape Wool', 'company', 'Xolani Mbeki'], ['Kalahari Safaris', 'sbc', 'Dirk Coetzee'],
  ['Greenpoint Architects', 'company', 'Leila Samuels'], ['Botha Family Trust', 'trust', 'Marlene Botha'],
]

const DOC_TITLES = ['Bank statement', 'Supplier invoices', 'Payroll report', 'Till slips', 'Sales invoices', 'Loan statement', 'IRP5 certificate', 'Medical aid certificate', 'Rental agreement', 'Fuel log']
/** Per month, oldest first. The last is this month. */
const DOCS_PER_MONTH = [180, 210, 260, 240, 320, 410, 380, 418]

const EXPENSES: { category: string; text: string[]; rand: number }[] = [
  { category: 'Salaries', text: ['Salaries', 'Weekly wages'], rand: 38_000 }, { category: 'Rent', text: ['Shop rent', 'Office rent'], rand: 22_000 },
  { category: 'Utilities', text: ['Eskom prepaid', 'City Power', 'Municipality rates'], rand: 6_000 }, { category: 'Office supplies', text: ['Waltons Stationery', 'Takealot printer paper', 'Metro Office Supply'], rand: 3_400 },
  { category: 'Fuel', text: ['Engen Garage', 'Shell N1 City', 'Sasol Fourways'], rand: 1_300 }, { category: 'Phone and internet', text: ['Vodacom contract', 'Afrihost fibre'], rand: 900 },
  { category: 'Insurance', text: ['Santam premium', 'OUTsurance premium'], rand: 1_700 }, { category: 'Bank charges', text: ['Bank charges', 'Card machine fee'], rand: 260 },
]
const UNSORTED = ['POS 4471 PURCHASE', 'EFT REF 90021', 'Mokoena supplies', 'CARD 8812 JHB', 'Bidvest delivery']

const STAMP = '10:00:00.000Z'

export function buildExample(today: IsoDate): Dataset {
  const rnd = random(20260912)
  const pick = <T,>(list: readonly T[]) => list[Math.floor(rnd() * list.length)]!
  let n = 0
  const id = () => `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`
  const data = emptyDataset()
  const months = lastMonths(today, DOCS_PER_MONTH.length)
  const start = `${months[0]}-01`
  const dayIn = (month: string) => {
    const last = month === monthOf(today) ? Number(today.slice(8)) : daysInMonth(Number(month.slice(0, 4)), Number(month.slice(5)))
    return iso(Number(month.slice(0, 4)), Number(month.slice(5)), 1 + Math.floor(rnd() * last))
  }

  data.clients = NAMES.map(([name, kind, contact], i): Client => {
    const vat = kind === 'company' || kind === 'sbc'
    const slug = name.toLowerCase().replace(/[^a-z]+/g, '')
    return {
      id: id(), name, kind, contact, email: `accounts@${slug}.example`, phone: `082 555 ${String(100 + i).padStart(4, '0')}`,
      taxNumber: `9${String(100000000 + i * 7919).slice(0, 9)}`, vatNumber: vat ? `4${String(200000000 + i * 6151).slice(0, 9)}` : '', vatRegistered: vat,
      yearEnd: 2, age: 'under65', notes: '', archived: false, createdAt: `${start}T${STAMP}`,
    }
  })

  months.forEach((month, m) => {
    for (let i = 0; i < DOCS_PER_MONTH[m]!; i++) {
      const receivedOn = dayIn(month)
      data.docs.push({ id: id(), clientId: data.clients[i % 50]!.id, title: pick(DOC_TITLES), requestedOn: addDays(receivedOn, -3), dueOn: null, receivedOn, filePath: null })
    }
  })

  // Clients who still owe documents. Everyone else is up to date.
  const owe = (name: string, titles: string[], asked: number, due: number, reminded?: number) => {
    const c = data.clients.find((x) => x.name === name)!
    for (const title of titles) data.docs.push({ id: id(), clientId: c.id, title, requestedOn: addDays(today, -asked), dueOn: addDays(today, due), receivedOn: null, filePath: null })
    if (reminded !== undefined) data.reminders.push({ id: id(), clientId: c.id, channel: 'whatsapp', message: 'Reminder', sentAt: `${addDays(today, -reminded)}T${STAMP}` })
  }
  owe('Sky Motors', ['November bank statement', 'Vehicle finance statement'], 19, -5)
  owe('Rafay Traders', ['Supplier invoices', 'Till slips'], 1, 6)
  owe('Dlamini & Sons', ['Payroll report'], 6, 4, 2)
  owe('Kruger Park Transfers', ['Fuel log'], 4, 5)
  owe('Winelands Events', ['Sales invoices'], 3, 8)
  owe('Ismail Hardware', ['Bank statement'], 7, 2, 3)
  owe('Mzansi Fitness', ['Loan statement'], 5, 9, 1)

  const quarter = quarterOf(today)
  for (let i = 0; i < 8; i++) {
    for (let k = 0; k < 62; k++) data.reminders.push({ id: id(), clientId: data.clients[(k * 3 + i) % 50]!.id, channel: 'whatsapp', message: 'Reminder', sentAt: `${addDays(`${months[i]}-01`, -1)}T${STAMP}` })
  }

  months.forEach((month, m) => {
    data.clients.forEach((client, c) => {
      const size = 0.35 + ((c * 37) % 100) / 60
      const add = (type: Tx['type'], description: string, rand: number, category: string | null, by: Tx['categorySource'], source: Tx['source'] = 'import') => {
        const date = dayIn(month)
        const amount: Cents = Math.max(5_000, Math.round(rand * size * (0.85 + rnd() * 0.3) * 100))
        data.txs.push({
          id: id(), clientId: client.id, date, description, type, amount, ...defaultVat(client, category, amount, 1500), category, categorySource: category ? by : null,
          confidence: by === 'ai' && category ? 84 + Math.floor(rnd() * 16) : null, source, items: null, filePath: null, createdAt: `${date}T${STAMP}`,
        })
      }
      add('income', `Invoice ${1000 + m * 50 + c}`, 118_000, 'Sales', 'ai')
      for (let e = 0; e < 5; e++) {
        const x = e < 2 ? EXPENSES[e]! : EXPENSES[2 + ((c + m + e) % 6)]!
        const manual = (c + e + m) % 6 === 0
        add('expense', pick(x.text), x.rand, x.category, manual ? 'manual' : 'ai', e > 2 ? 'receipt' : 'import')
      }
    })
  })
  const active = (name: string) => data.clients.find((c) => c.name === name)!
  UNSORTED.forEach((text, i) => {
    const client = data.clients[i * 4]!
    data.txs.push({ id: id(), clientId: client.id, date: addDays(today, -i), description: text, type: 'expense', amount: 48_500 + i * 13_725, vat: 0, treatment: 'none', category: null, categorySource: null, confidence: null, source: 'import', items: null, filePath: null, createdAt: `${addDays(today, -i)}T${STAMP}` })
  })
  const shop = active('Karoo Coffee Roasters')
  data.txs.push({
    id: id(), clientId: shop.id, date: today, description: 'Metro Office Supply', type: 'expense', amount: 106_500, ...defaultVat(shop, 'Office supplies', 106_500, 1500),
    category: 'Office supplies', categorySource: 'ai', confidence: 98, source: 'receipt', items: [{ label: 'A4 paper x5', amount: 32_500 }, { label: 'Toner', amount: 74_000 }], filePath: null, createdAt: `${today}T23:59:00.000Z`,
  })

  // 46 of 50 clients agree with the bank this quarter. The other four are still open.
  const open = new Set(['Sky Motors', 'Rafay Traders', 'Dlamini & Sons', 'Ismail Hardware'])
  for (const c of data.clients) {
    if (open.has(c.name)) continue
    const opening = 2_500_000
    data.reconciliations.push({ id: id(), clientId: c.id, quarter, opening, statement: reconcile(data, c.id, quarter, { opening, statement: null }).closing })
  }

  addReturns(data, today, id, rnd)
  return data
}

function addReturns(data: Dataset, today: IsoDate, id: () => string, rnd: () => number) {
  const main: Record<ClientKind, ReturnType> = { individual: 'ITR12', sole_prop: 'ITR12', company: 'ITR14', sbc: 'ITR14', trust: 'ITR12T', turnover: 'TT03' }
  const add = (client: Client, type: ReturnType, period: string, dueOn: IsoDate, status: ReturnStatus, readyOn: IsoDate | null) => {
    data.returns.push({
      id: id(), clientId: client.id, type, period, dueOn, status, amount: status === 'ready' || status === 'filed' ? Math.round((4_000 + rnd() * 60_000) * 100) : null, workings: null,
      readyOn, filedOn: status === 'filed' ? readyOn : null,
    })
  }
  const months = lastMonths(today, 7)
  // Older months: filed, with a little more work done each month.
  const filed = [9, 12, 14, 15, 19, 24]
  filed.forEach((count, m) => {
    for (let i = 0; i < count; i++) {
      const c = data.clients[(i * 7 + m) % 50]!
      const month = `${months[m]}-15`
      add(c, c.vatRegistered ? 'VAT201' : 'EMP201', monthOf(addMonths(month, -1)), lastWeekday(month), 'filed', addDays(`${months[m]}-01`, i % 25))
    }
  })
  const owing = new Set(data.docs.filter((d) => !d.receivedOn).map((d) => d.clientId))
  const year = String(taxYearOf(today) - 1)
  const due = (days: number) => addDays(today, days)
  let ready = 0
  data.clients.forEach((c, i) => {
    if (owing.has(c.id)) add(c, main[c.kind], year, due(i < 4 ? 9 : 40 + i), 'missing_docs', null)
    else if (ready < 38) add(c, main[c.kind], year, due(25 + (ready++ % 30)), 'ready', monthOf(addDays(today, -(i % 9))) === monthOf(today) ? addDays(today, -(i % 9)) : today)
    else add(c, main[c.kind], year, due(45 + i), 'in_progress', null)
  })
}
