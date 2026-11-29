import { type CadenceObservation, type DateKey, utcDayKey } from '../../shared/api.js'
import { cadenceDayLabel, cadenceGrid } from '../cadence.js'
import { counted, fullDate } from '../day-names.js'

const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'] as const
const CALENDAR_DAYS = 35
const DAY_MS = 86_400_000

export function DayCalendar({
  label,
  today,
  days,
  current,
  onPick,
}: {
  readonly label: string
  readonly today: DateKey
  readonly days: readonly CadenceObservation[]
  readonly current?: DateKey | undefined
  onPick(date: DateKey): void
}) {
  const counts = new Map(days.map(({ date, count }) => [date, count]))
  const peak = Math.max(1, ...counts.values())
  const noon = Date.parse(`${today}T12:00:00Z`)
  const weekday = (new Date(noon).getUTCDay() + 6) % 7
  const first = noon - (weekday + 28) * DAY_MS
  const cells = Array.from({ length: CALENDAR_DAYS }, (_, index) => utcDayKey(first + index * DAY_MS))
  return (
    <div className="x-calendar" role="group" aria-label={label}>
      {WEEKDAYS.map((day) => (
        <span key={day} aria-hidden="true">
          {day.charAt(0)}
        </span>
      ))}
      {cells.map((date) => {
        if (date > today) return <span key={date} aria-hidden="true" />
        const count = counts.get(date) ?? 0
        const described = `${counted(count, 'Feed Item')} on ${fullDate(date)}`
        return (
          <button
            key={date}
            type="button"
            disabled={count === 0}
            data-today={date === today ? '' : undefined}
            aria-current={date === current ? 'date' : undefined}
            aria-label={described}
            title={described}
            style={count > 0 ? { '--strength': `${Math.round(35 + (65 * count) / peak)}%` } : undefined}
            onClick={() => onPick(date)}
          >
            {Number(date.slice(8))}
          </button>
        )
      })}
    </div>
  )
}

export function CadenceGrid({
  feedTitle,
  cadence,
  onPickDay,
}: {
  readonly feedTitle: string
  readonly cadence: readonly CadenceObservation[]
  onPickDay(date: DateKey): void
}) {
  const grid = cadenceGrid(cadence)
  return (
    <div className="x-cadence" role="group" aria-label={`26 weeks of Cadence for ${feedTitle}`}>
      {grid.columns.flatMap((column) =>
        column.cells.map((cell) =>
          cell.count > 0 ? (
            <button
              key={cell.date}
              type="button"
              data-level={cell.level}
              aria-label={`${cadenceDayLabel(cell)}, show that day`}
              title={cadenceDayLabel(cell)}
              onClick={() => onPickDay(cell.date)}
            />
          ) : (
            <i key={cell.date} />
          ),
        ),
      )}
    </div>
  )
}
