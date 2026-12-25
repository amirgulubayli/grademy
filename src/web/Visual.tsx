import { useState } from 'react'
import type { Visual } from '../domain/types'
import './visual.css'

type Props = { visual: Visual; onChange?: (next: Visual) => void }
type Lever = Extract<Visual, { kind: 'lever' }>
type Curve = Extract<Visual, { kind: 'curve' }>
const fmt = (n: number) => Number(n.toPrecision(5))

function LeverPlot({
  force,
  distance,
  angle,
  maxDistance,
  maxForce,
}: Lever & { maxDistance: number; maxForce: number }) {
  const t = (angle * Math.PI) / 180,
    cos = Math.cos(t),
    sin = Math.sin(t)
  const length = (165 * distance) / maxDistance
  const tip = 60 + length
  const size = 32 + (22 * force) / maxForce
  const footX = 60 + length * sin * sin,
    footY = 125 + length * cos * sin
  const desc = `A horizontal arm extends ${distance} m right of the pivot. A ${force} N force acts at its end, ${angle}° anticlockwise from horizontal right. The dashed line extends the force. The perpendicular runs from the pivot to that line.`
  return (
    <>
      <svg viewBox="0 0 320 232" role="img" aria-label={desc}>
        <path d={`M60 125H${tip}`} className="vl-arm" />
        <g transform={`translate(${tip} 125) rotate(${-angle})`}>
          <path d="M-300 0H300" className="vl-guide" />
          <path d={`M0 0H${size}m-8 -5l8 5 -8 5`} className="vl-force" />
        </g>
        <path d={`M60 125L${footX} ${footY}`} className="vl-normal" />
        {length * sin > 14 && Math.abs(length * cos) > 14 && (
          <path
            transform={`translate(${footX} ${footY}) rotate(${-angle})`}
            d={`M0 -8h${Math.sign(cos) * 8}v8`}
            className="vl-normal"
          />
        )}
        <circle cx="60" cy="125" r="5" />
        <text x="12" y="147">
          Pivot
        </text>
        <path d={`M${tip} 125h40`} className="vl-guide" />
        {angle > 0 && <path d={`M${tip + 23} 125A23 23 0 0 0 ${tip + 23 * cos} ${125 - 23 * sin}`} />}
        <text x={tip + 31} y="113">
          {angle}°
        </text>
        <text x={Math.max(43, tip + size * cos)} y={Math.min(88, 112 - size * sin)} textAnchor="middle">
          {force} N
        </text>
      </svg>
      <figcaption>
        Arm length {distance} m. The dashed line follows the force.{' '}
        {angle === 0 || angle === 180
          ? 'This line passes through the pivot.'
          : 'The green segment marks the shortest path from the pivot to that line.'}
      </figcaption>
    </>
  )
}

function CurvePlot({ a, b, c, x, h }: Curve & { h: number }) {
  const f = (v: number) => a * v * v + b * v + c
  const extent = Math.max(4, Math.ceil(Math.abs(x) + h))
  const vertex = a ? Math.max(-extent, Math.min(extent, -b / (2 * a))) : 0
  const values = [0, f(-extent), f(extent), f(vertex)]
  const low = Math.min(...values),
    high = Math.max(...values)
  const X = (v: number) => 160 + (v * 130) / extent
  const Y = (v: number) => 199 - (166 * (v - low)) / (high - low || 1)
  const slope = (f(x + h) - f(x)) / h
  const line = (v: number) => f(x) + slope * (v - x)
  const formula = `y = ${a}x² ${b < 0 ? '−' : '+'} ${Math.abs(b)}x ${c < 0 ? '−' : '+'} ${Math.abs(c)}`
  const points = `P (${fmt(x)}, ${fmt(f(x))}) and Q (${fmt(x + h)}, ${fmt(f(x + h))})`
  return (
    <>
      <svg
        viewBox="0 0 320 232"
        role="img"
        aria-label={`${formula}. A secant joins ${points}. Horizontal separation ${h}.`}
      >
        <path d={`M16 ${Y(0)}H302 M160 17V213`} className="vl-axis" />
        <text x="305" y={Y(0) + 4}>
          x
        </text>
        <text x="167" y="18">
          y
        </text>
        <text x="30" y={Y(0) + 17} textAnchor="middle">
          −{extent}
        </text>
        <text x="290" y={Y(0) + 17} textAnchor="middle">
          {extent}
        </text>
        <path
          className="vl-normal"
          d={`M30 ${Y(f(-extent))}Q160 ${Y(c - a * extent * extent)} 290 ${Y(f(extent))}`}
        />
        <path className="vl-force" d={`M30 ${Y(line(-extent))}L290 ${Y(line(extent))}`} />
        {[x, x + h].map((v, i) => (
          <g key={i}>
            <path className="vl-guide" d={`M${X(v)} ${Y(f(v))}V${Y(0)}`} />
            <circle cx={X(v)} cy={Y(f(v))} r="3.5" />
            <text x={X(v) + (i ? 9 : -17)} y={Y(f(v)) - 7}>
              {i ? 'Q' : 'P'}
            </text>
          </g>
        ))}
      </svg>
      <figcaption>
        {formula}. The secant joins {points}. Reduce the step to bring Q closer to P.
      </figcaption>
    </>
  )
}

function Slider({
  label,
  value,
  min,
  max,
  step,
  unit = '',
  change,
}: {
  label: string
  value: number
  min: number
  max: number
  step: number
  unit?: string
  change: (v: number) => void
}) {
  return (
    <label>
      <span>{label}</span>
      <span>
        {value}
        {unit}
      </span>
      <input
        type="range"
        aria-label={label}
        aria-valuetext={value + unit}
        min={min}
        max={max}
        value={value}
        step={step}
        onChange={(e) => change(e.currentTarget.valueAsNumber)}
      />
    </label>
  )
}

function Series({ item, move }: { item: Extract<Visual, { kind: 'series' }>; move: (v: Visual) => void }) {
  const values = item.points.map((p) => p.value)
  const low = Math.min(0, ...values),
    high = Math.max(0, ...values)
  const y = (n: number) => 140 - (124 * (n - low)) / (high - low || 1)
  const x = (i: number) => 55 + (295 * i) / (values.length - 1)
  const active = item.points[item.selected]
  return (
    <>
      <strong>
        {item.measure} by {item.axis}
      </strong>
      <svg
        viewBox="0 0 370 168"
        role="img"
        aria-label={item.points.map((p) => p.label + ' ' + p.value).join(', ')}
      >
        <path className="vl-axis" d={'M55 16 V140 M55 ' + y(0) + ' H350'} />
        <text x={49} y={21} textAnchor="end">
          {fmt(high)}
        </text>
        <text x={49} y={141} textAnchor="end">
          {fmt(low)}
        </text>
        <path
          className="vl-normal"
          d={item.points.map((p, i) => (i ? 'L' : 'M') + x(i) + ' ' + y(p.value)).join(' ')}
        />
        {item.points.map((p, i) => (
          <g key={i}>
            <circle
              cx={x(i)}
              cy={y(p.value)}
              r={i === item.selected ? 6 : 3}
              fill={i === item.selected ? 'var(--coral)' : 'currentColor'}
            />
            {(values.length <= 10 || item.selected === i || !i || i === values.length - 1) && (
              <text x={x(i)} y={161} textAnchor="middle">
                {i + 1}
              </text>
            )}
          </g>
        ))}
      </svg>
      <figcaption aria-live="polite">
        {item.selected + 1} · {active.label} · {active.value} {item.measure}
      </figcaption>
      <Slider
        label="Selected point"
        value={item.selected + 1}
        min={1}
        max={values.length}
        step={1}
        change={(n) => move({ ...item, selected: n - 1 })}
      />
      <details>
        <summary>View data</summary>
        <ol>
          {item.points.map((p) => (
            <li key={p.label}>
              {p.label} · {p.value}
            </li>
          ))}
        </ol>
      </details>
    </>
  )
}

export function VisualLab({ visual, onChange }: Props) {
  const [start, setStart] = useState(visual)
  const [current, setCurrent] = useState(visual)
  const step = current.kind === 'curve' ? (current.step ?? 1) : 1
  // A parent can echo our edits back as props. Keep the initial snapshot for reset.
  const [previous, setPrevious] = useState(visual)
  if (JSON.stringify(previous) !== JSON.stringify(visual)) {
    setPrevious(visual)
    if (JSON.stringify(visual) !== JSON.stringify(current)) {
      setStart(visual)
      setCurrent(visual)
    }
  }
  function update(next: Visual) {
    setCurrent(next)
    onChange?.(next)
  }
  const maxDistance = start.kind === 'lever' ? Math.max(1, start.distance) : 1
  const maxForce = start.kind === 'lever' ? Math.max(120, start.force) : 120
  const extent = start.kind === 'curve' ? Math.max(3, Math.abs(start.x)) : 3
  return (
    <figure className="visual-lab">
      {current.kind === 'series' ? (
        <Series item={current} move={update} />
      ) : current.kind === 'lever' ? (
        <>
          <LeverPlot {...current} maxDistance={maxDistance} maxForce={maxForce} />
          <Slider
            label="Angle"
            value={current.angle}
            min={0}
            max={180}
            step={1}
            unit="°"
            change={(angle) => update({ ...current, angle })}
          />
          <Slider
            label="Arm length"
            value={current.distance}
            min={Math.min(0.1, current.distance)}
            max={maxDistance}
            step={0.05}
            unit=" m"
            change={(distance) => update({ ...current, distance })}
          />
          <Slider
            label="Force"
            value={current.force}
            min={Math.min(5, current.force)}
            max={maxForce}
            step={5}
            unit=" N"
            change={(force) => update({ ...current, force })}
          />
        </>
      ) : (
        <>
          <CurvePlot {...current} h={step} />
          <Slider
            label="Point P · x"
            value={current.x}
            min={-extent}
            max={extent}
            step={0.1}
            change={(x) => update({ ...current, x })}
          />
          <Slider
            label="Step from P to Q"
            value={step}
            min={0.1}
            max={1}
            step={0.1}
            change={(step) => update({ ...current, step })}
          />
        </>
      )}
      <div>
        <span>Explore freely. The question stays fixed.</span>
        <button
          type="button"
          onClick={() => {
            update(start)
          }}
        >
          Reset
        </button>
      </div>
    </figure>
  )
}
