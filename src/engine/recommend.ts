import { about, addDays, at, clock, dateKey, dur, HOUR, MIN, minuteClock, plural, round5 } from '../lib/time'
import type { Sleep } from '../types'
import { byStart, sleptMinutes, type Slot } from './days'
import type { Learned, Param } from './learn'

const MIN_NAP = 30
export const MAX_NAP = 120
/** O tyle minut wieczór może się przesunąć, zanim zaproponujemy wybudzenie. */
const BED_SLACK = 45
/** O tyle sen w dzień może przekroczyć cel. */
const DAY_SLACK = 30
const MORNING_SLACK = 60
/** O tyle drzemka może przekroczyć plan, gdy w dziennym celu zostaje niewykorzystany sen. */
const NAP_SLACK = 30
/** Wcześniejszej nocy nie proponujemy, nawet gdy ostatnia drzemka wypadła. */
const EARLY_BED = 75
/** Po tylu godzinach bez wpisu nie zgadujemy, tylko prosimy o uzupełnienie. */
const STALE_HOURS = 7

export interface NapPlan {
  start: number
  /** Dokąd według planu potrwa drzemka. */
  end: number
  length: number
  range: [number, number]
  /** Zawsze równe górnej granicy `range`. */
  wakeBy: number
  wakeWhy: string
}

export interface NightPlan {
  start: number
  /** Prognoza samego snu, bez pobudek. */
  sleep: number
  range: [number, number]
  /** Wyuczony cel, niezależny od dzisiejszego dnia. */
  goal: number
  morning: number
  /** Nigdy wcześniej niż `morning`. */
  wakeBy: number
  /** Prognoza skrócona, bo dziecko zasnęło późno, a poranek nie powinien się przesunąć. */
  capped: boolean
}

export type Status =
  | { type: 'empty' }
  | { type: 'stale'; since: number }
  | { type: 'awake'; since: number; next: 'nap' | 'night'; from: number; best: number; to: number }
  | { type: 'nap'; sleep: Sleep; forgotten: boolean; maybeNight: boolean }
  | { type: 'night'; sleep: Sleep; forgotten: boolean }
  | { type: 'night-waking'; sleep: Sleep; since: number }

export interface Advice {
  status: Status
  /** Drzemki zakończone od porannej pobudki. */
  done: Sleep[]
  /** Trwająca drzemka (jeśli jest) i kolejne. */
  naps: NapPlan[]
  night: NightPlan | null
  daySoFar: number
  dayTarget: number
  /** Sen w dzień razem z zaplanowanymi drzemkami. */
  dayForecast: number
  why: { when: string[]; length: string[]; wake: string[]; night: string[] }
}

const clamp = (x: number, lo: number, hi: number) => Math.min(Math.max(x, lo), hi)
const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0)

const FACTORS = Array.from({ length: 12 }, (_, i) => 0.5 + i / 10)
const PAIRS = FACTORS.flatMap((f) => FACTORS.map((g) => [f, g] as const))

interface Timeline {
  naps: { start: number; length: number }[]
  bed: number
}

interface PlanInput {
  learned: Learned
  now: number
  /** Ostatnia pobudka albo początek trwającej drzemki. */
  from: number
  napping: boolean
  doneCount: number
  slept: number
  dayTarget: number
  bedTarget: number
  /** Ostatnia drzemka była krótka, więc pierwsze okno jest krótsze. */
  shortNap: boolean
  maxNap: number
}

/**
 * Sprawdza układy od 0 do 6 kolejnych drzemek o różnej długości i wybiera ten, który najmniej
 * odbiega od okien czuwania dziecka, jego typowej długości drzemek i liczby drzemek.
 */
export function planRest(p: PlanInput): Timeline {
  const { learned: L, now, from, napping, doneCount } = p
  // Trwająca drzemka jest planowana od zaśnięcia, żeby podpowiedź nie zmieniała się w jej trakcie.
  const elapsed = napping ? 0 : Math.max(0, (now - from) / MIN)
  const available = (p.bedTarget - from) / MIN
  const typical = clamp(L.napLength.value, MIN_NAP, p.maxNap)
  const budget = Math.max(0, p.dayTarget - p.slept)
  let best: { cost: number; line: Timeline } | null = null

  for (let n = napping ? 1 : 0; n <= 6; n++) {
    const windows = Array.from({ length: n + 1 }, (_, i) => {
      if (napping && i === 0) return 0
      const slot: Slot = i === n ? 'bed' : doneCount + i
      return L.window(slot).value * (i === 0 && p.shortNap ? 0.9 : 1)
    })
    // Ostatnia z kilku drzemek bywa krótsza, więc jej długość dobieramy osobno.
    const lastTypical = doneCount + n >= 3 ? Math.max(typical * 0.8, MIN_NAP) : typical
    for (const [f, g] of n === 0 ? [[1, 1] as const] : n === 1 ? FACTORS.map((x) => [1, x] as const) : PAIRS) {
      const main = clamp(typical * f, MIN_NAP, p.maxNap)
      const final = clamp(lastTypical * g, MIN_NAP, p.maxNap)
      const asleep = n ? main * (n - 1) + final : 0
      // Okno, które już minęło, jest faktem; dopasować można tylko resztę dnia.
      const overdue = !napping && elapsed > windows[0]! * 1.15
      const fixed = overdue ? elapsed : 0
      const rest = overdue ? sum(windows.slice(1)) : sum(windows)
      const stretch =
        rest > 0 ? Math.max(available - asleep - fixed, 1) / rest : Math.max(available, elapsed) / windows[0]!
      const cost =
        2.2 * Math.abs(Math.log(Math.max(stretch, 0.05))) +
        (n ? (1.2 * ((n - 1) * Math.abs(Math.log(main / typical)) + Math.abs(Math.log(final / lastTypical)))) / n : 0) +
        (0.25 * Math.abs(budget - asleep)) / 60 +
        0.12 * Math.abs(doneCount + n - L.naps.value)
      if (best && cost >= best.cost) continue

      const s = clamp(stretch, 0.88, 1.15)
      const naps: Timeline['naps'] = []
      let t = from
      for (let i = 0; i < n; i++) {
        const start = napping && i === 0 ? from : Math.max(t + windows[i]! * s * MIN, now)
        const length = i === n - 1 ? final : main
        naps.push({ start, length })
        t = Math.max(start + length * MIN, napping && i === 0 ? now : 0)
      }
      best = { cost, line: { naps, bed: Math.max(t + windows[n]! * s * MIN, now, p.bedTarget - EARLY_BED * MIN) } }
    }
  }
  return best!.line
}

export function advise(sleeps: Sleep[], learned: Learned, now: number, maxNap = MAX_NAP): Advice {
  const L = learned
  const all = sleeps.filter((s) => s.start <= now).sort(byStart)
  const last = all.at(-1)
  const dayTarget = clamp(L.daySleep.value, L.base.daySleep * 0.7, L.base.daySleep * 1.3)
  const none: Advice = {
    status: { type: 'empty' }, done: [], naps: [], night: null, daySoFar: 0, dayTarget, dayForecast: 0,
    why: { when: [], length: [], wake: [], night: [] },
  }
  if (!last) return none

  // Dzień liczymy od końca ostatniej zakończonej nocy.
  const lastNight = all.findLast((s) => s.kind === 'night')
  const nightOpen = last.kind === 'night' && last.end === null
  const cut = nightOpen ? all.findLast((s) => s.kind === 'night' && s.end !== null) : lastNight
  const since = Math.max(cut?.end ?? 0, (nightOpen ? last.start : now) - 20 * HOUR)
  const done = all.filter((s) => s.kind === 'nap' && s.end !== null && s.start >= since)
  const slept = sum(done.map((s) => sleptMinutes(s, now)))

  const nightFrom = (start: number, daySleep: number): NightPlan => {
    // Mniej snu w dzień częściowo odbija się w nocy; pełnego wyrównania nie zakładamy.
    const goal = L.nightSleep.value
    const natural = clamp(goal + 0.3 * (L.daySleep.value - daySleep), goal * 0.85, goal * 1.15)
    const nextDay = addDays(dateKey(start - 12 * HOUR), 1)
    const latest = at(nextDay, L.morning.value + MORNING_SLACK)
    // Rano nie budzimy, dopóki dziecko nie prześpi 90% zwykłej nocy.
    const wakeBy = Math.max(latest, start + (goal * 0.9 + L.nightAwake.value) * MIN)
    const longest = (wakeBy - start) / MIN - L.nightAwake.value
    const sleep = Math.min(natural, longest)
    const morning = start + (sleep + L.nightAwake.value) * MIN
    const spread = 45 - 15 * L.nightSleep.trust
    return {
      start, sleep, goal, morning,
      range: [round5(sleep - spread), round5(Math.min(sleep + spread, longest))],
      wakeBy, capped: natural - longest >= 5,
    }
  }

  const source = (p: Param) =>
    p.n
      ? `profil bazowy ${dur(p.base)}, u Twojego dziecka średnio ${dur(p.own!)} (${p.n} ${plural(p.n, 'pomiar', 'pomiary', 'pomiarów')}; dane dziecka ważą ${Math.round(p.trust * 100)}%)`
      : `na razie szacunek z profilu bazowego: ${dur(p.value)}`

  const nightWhy = (night: NightPlan, daySleep: number) => {
    const diff = Math.round(night.sleep - night.goal)
    return [
      `Sen nocny: ${source(L.nightSleep)}.`,
      night.capped
        ? `Zaśnięcie jest późne, więc skracam prognozę do ${dur(night.sleep)}, żeby poranek nie przesunął się za ${about(night.wakeBy)}.`
        : Math.abs(diff) >= 5
        ? `W dzień ${diff > 0 ? 'mniej' : 'więcej'} snu niż zwykle (${dur(daySleep)} wobec ${dur(L.daySleep.value)}), więc prognoza nocy jest o ${Math.abs(diff)} min ${diff > 0 ? 'dłuższa' : 'krótsza'}.`
        : `Sen w dzień jest blisko typowego (${dur(L.daySleep.value)}), więc prognoza odpowiada zwykłej nocy.`,
      `Do godziny pobudki doliczam około ${Math.round(L.nightAwake.value)} min czuwania na nocne pobudki.`,
    ]
  }

  if (nightOpen) {
    const night = nightFrom(last.start, slept)
    const open = last.wakings.find((w) => w.end === null)
    return {
      ...none,
      status: open
        ? { type: 'night-waking', sleep: last, since: open.start }
        : { type: 'night', sleep: last, forgotten: now - last.start > 15 * HOUR },
      done, night, daySoFar: slept, dayForecast: slept,
      why: {
        ...none.why,
        night: nightWhy(night, slept),
        wake: [
          `Zwykła poranna pobudka wypada około ${minuteClock(L.morning.value)}. Sen dłuższy o ponad godzinę zwykle przesuwa wszystkie drzemki i wieczór.`,
          'Jeśli dziecko odsypia chorobę, szczepienie albo ciężką noc, pozwól mu spać.',
        ],
      },
    }
  }

  const napping = last.end === null
  const from = last.end ?? last.start
  if (!napping && now - from > STALE_HOURS * HOUR) return { ...none, status: { type: 'stale', since: from } }

  // Zwykłe granice wieczoru ustępują porze, którą rodzic ustawił sam.
  const target = clamp(L.bedtime.value, Math.min(18 * 60, L.base.bedtime), Math.max(21.5 * 60, L.base.bedtime))
  const bedTarget = at(dateKey(from - 4 * HOUR), target)
  const lastNap = napping ? undefined : last.kind === 'nap' ? last : undefined
  const lastNapLength = lastNap ? sleptMinutes(lastNap, now) : null
  const shortNap = lastNapLength !== null && lastNapLength < 35
  const line = planRest({
    learned: L, now, from, napping, doneCount: done.length, slept, dayTarget, bedTarget, shortNap, maxNap,
  })

  const bedWindow = L.window('bed').value
  let before = slept
  const naps = line.naps.map((nap, i): NapPlan => {
    const left = line.naps.length - 1 - i
    // Twarde ograniczenia długości; wygrywa najwcześniejsze.
    const later = Array.from({ length: left }, (_, j) => L.window(done.length + i + 1 + j).value * 0.88 + MIN_NAP)
    const limits = [
      { minutes: maxNap, why: `Drzemka powyżej ${dur(maxNap)} zwykle zabiera sen kolejnym drzemkom i nocy.` },
      {
        minutes: dayTarget + DAY_SLACK - before - left * MIN_NAP,
        why: `Dzienny cel snu to ${dur(dayTarget)}. Dłuższa drzemka przekroczyłaby go o ponad ${DAY_SLACK} min${left ? ` i zabrała miejsce na ${left} ${plural(left, 'kolejną drzemkę', 'kolejne drzemki', 'kolejnych drzemek')}` : ''}.`,
      },
      {
        minutes: (bedTarget - nap.start) / MIN + BED_SLACK - bedWindow * 0.88 - sum(later),
        why: `Przed nocą dziecko potrzebuje około ${dur(bedWindow)} czuwania. Późniejsza pobudka przesunęłaby noc za ${minuteClock(target + BED_SLACK)}.`,
      },
    ]
    const limit = limits.reduce((a, b) => (b.minutes < a.minutes ? b : a))
    const max = Math.max(limit.minutes, 20)
    const current = napping && i === 0
    const want = Math.min(nap.length, max)
    // Wybudzenie trzyma się planu: niewykorzystany sen z dziennego celu może wydłużyć drzemkę, ale nie kosztem kolejnych.
    const unspent = dayTarget - before - want - sum(line.naps.slice(i + 1).map((x) => x.length))
    const planned = Math.max(want * 1.15, want + Math.min(unspent, NAP_SLACK))
    const low = round5(want * 0.85)
    const high = Math.max(low + 5, round5(Math.min(planned, max)))
    const length = current ? Math.max(want, (now - nap.start) / MIN) : want
    before += length
    return {
      start: nap.start,
      end: nap.start + length * MIN,
      length,
      range: [low, high],
      wakeBy: nap.start + high * MIN,
      wakeWhy: planned < max
        ? `Plan zakłada tu około ${dur(round5(want))} snu. Dłuższa drzemka ${left ? 'przesunęłaby kolejne drzemki i noc' : 'przesunęłaby noc'}.`
        : limit.why,
    }
  })
  const night = nightFrom(line.bed, before)

  const nextIsNap = naps.length > 0
  const slot: Slot = !nextIsNap ? 'bed' : done.length
  const win = L.window(slot)
  const best = napping ? 0 : nextIsNap ? naps[0]!.start : line.bed
  const planned = from + win.value * (shortNap ? 0.9 : 1) * MIN
  const ideal = napping ? 0 : Math.min(best, Math.max(planned + win.value * 0.15 * MIN, nextIsNap ? 0 : bedTarget - EARLY_BED * MIN))

  const when = napping
    ? []
    : [
        `${slot === 'bed' ? 'Okno czuwania przed nocą' : `Okno czuwania przed drzemką nr ${done.length + 1}`}: ${source(win)}.`,
        ...(shortNap ? [`Ostatnia drzemka trwała tylko ${dur(lastNapLength!)}, więc skracam okno o 10%.`] : []),
        ...(Math.abs(ideal - planned) >= 5 * MIN
          ? [`Przesuwam porę o ${Math.round(Math.abs(ideal - planned) / MIN)} min ${ideal > planned ? 'później' : 'wcześniej'}, żeby noc wypadła bliżej ${minuteClock(target)}.`]
          : []),
        ...(slot === 'bed' && done.length
          ? [`Kolejna drzemka zbyt mocno opóźniłaby noc. Zwykła pora zasypiania to około ${minuteClock(target)}.`]
          : []),
        'Ziewanie, tarcie oczu i marudzenie są ważniejsze niż zegar.',
      ]

  const first = naps[0]
  return {
    status: napping
      ? {
          type: 'nap', sleep: last, forgotten: now - last.start > 4 * HOUR,
          maybeNight: last.start > bedTarget - 60 * MIN,
        }
      : {
          type: 'awake', since: from, next: nextIsNap ? 'nap' : 'night',
          from: ideal - win.value * 0.1 * MIN, best: ideal, to: ideal + win.value * 0.12 * MIN,
        },
    done, naps, night,
    daySoFar: slept + (napping ? (now - last.start) / MIN : 0),
    dayTarget, dayForecast: before,
    why: {
      when,
      length: first
        ? [
            `Długość drzemki: ${source(L.napLength)}.`,
            `Dziś w dzień: ${dur(slept)} snu${napping ? ' przed tą drzemką' : ''}, cel ${dur(dayTarget)}. ${
              naps.length === 1 ? 'To ostatnia planowana drzemka.' : `W planie ${naps.length} ${plural(naps.length, 'drzemka', 'drzemki', 'drzemek')}, razem z tą.`
            }`,
            ...L.trends.filter((t) => t.id === 'shorter' || t.id === 'longer').map((t) => t.text),
          ]
        : [],
      wake: first ? [first.wakeWhy, 'Jeśli dziecko jest chore albo wyraźnie potrzebuje snu, nie wybudzaj go dla planu.'] : [],
      night: [
        `Pora nocy: ostatnia pobudka plus około ${dur(bedWindow)} czuwania, przy zwykłej porze ${minuteClock(target)}.`,
        ...nightWhy(night, before),
      ],
    },
  }
}

/** Krótki opis stanu, wspólny dla ekranu i tytułu karty. */
export function headline(a: Advice, now: number): { title: string; detail: string } {
  const s = a.status
  const ago = (t: number) => dur((now - t) / MIN)
  switch (s.type) {
    case 'empty':
      return { title: 'Zacznij od pierwszego wpisu', detail: 'Naciśnij przycisk, gdy dziecko zaśnie, albo dodaj ostatni sen wstecz.' }
    case 'stale':
      return { title: 'Brakuje ostatnich wpisów', detail: `Ostatni zapisany sen skończył się ${ago(s.since)} temu. Dodaj brakujące drzemki albo zacznij od nowego zaśnięcia.` }
    case 'awake': {
      const what = s.next === 'nap' ? 'drzemkę' : 'noc'
      const left = Math.round((s.best - now) / MIN)
      const detail =
        now > s.to
          ? `Najlepsza pora na ${what} minęła około ${about(s.best)}. Połóż dziecko, gdy tylko się da.`
          : now >= s.from
            ? `Teraz jest dobra pora na ${what} (do ok. ${about(s.to)}).`
            : `Okno na ${what} za ok. ${dur(Math.max(5, round5(left)))} (ok. ${about(s.best)}).`
      return { title: now - s.since < MIN ? 'Właśnie się obudziło' : `Nie śpi od ${ago(s.since)}`, detail }
    }
    case 'nap': {
      if (s.forgotten) return { title: `Śpi od ${clock(s.sleep.start)}`, detail: 'To już ponad 4 h. Jeśli pobudka była wcześniej, popraw jej godzinę.' }
      const n = a.naps[0]!
      const detail =
        now >= n.wakeBy
          ? `Rozważ wybudzenie teraz. Sugerowana pora minęła o ${about(n.wakeBy)}.`
          : `Sugerowana długość: ${n.range[0]}–${n.range[1]} min. Rozważ wybudzenie ok. ${about(n.wakeBy)}.`
      return { title: `Śpi od ${clock(s.sleep.start)}`, detail }
    }
    case 'night': {
      if (s.forgotten) return { title: `Noc od ${clock(s.sleep.start)}`, detail: 'To już ponad 15 h. Jeśli dziecko wstało wcześniej, popraw godzinę pobudki.' }
      const n = a.night!
      const detail =
        now >= n.wakeBy
          ? 'Rozważ pobudkę, żeby nie przesunąć dzisiejszych drzemek.'
          : `Prognoza: ${dur(round5(n.sleep))} snu, pobudka ok. ${about(Math.max(n.morning, now))}.`
      return { title: `Noc od ${clock(s.sleep.start)}`, detail }
    }
    case 'night-waking':
      return { title: `Nocna pobudka od ${clock(s.since)}`, detail: `Trwa ${ago(s.since)}. Zapisz, gdy dziecko znów zaśnie.` }
  }
}
