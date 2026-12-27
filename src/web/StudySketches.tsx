export function Sketch({ kind }: { kind: 'chat' | 'pencil' | 'calendar' }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 120 90" className="story-art">
      <g className="ink">
        {kind === 'chat' ? (
          <>
            <path d="M54 36Q106 28 108 41L105 65Q104 72 94 71L99 82 80 71 53 70Z" fill="#bcead9" />
            <path
              d="M11 20Q10 12 21 11L73 13Q81 13 80 23L77 52Q77 58 69 58L39 57 20 69 23 56Q13 56 13 50Z"
              fill="var(--paper)"
            />
            <path d="M24 29Q47 27 64 30M24 39L52 40" />
            <path d="M90 21l8-8m-2 14 11-2m-22-11 3-10" stroke="#f4765f" strokeWidth="3.5" />
          </>
        ) : kind === 'pencil' ? (
          <>
            <path d="M12 69Q39 83 80 76T106 82" strokeDasharray="3 6" />
            <g transform="rotate(-37 60 43)">
              <path d="M26 30L85 30 85 53 26 52 7 41Z" fill="#ffdc72" />
              <path d="M26 30L26 52 7 41Z" fill="#fffaf3" />
              <path d="M15 36L15 45 7 41Z" fill="var(--ink)" />
              <path d="M26 41L84 41" />
              <path d="M85 30L98 30Q106 36 101 52L85 53Z" fill="#ff907e" />
              <path d="M78 31L78 51" />
            </g>
            <path d="M19 20Q28 23 33 13Q31 23 40 27Q31 25 26 36Q27 25 19 20Z" fill="#ffce66" />
          </>
        ) : (
          <>
            <g transform="rotate(7 62 43)">
              <path d="M20 19Q55 15 99 18L96 75Q55 77 21 76Z" fill="var(--paper)" />
              <path d="M20 19Q55 15 99 18L98 34Q51 31 20 34Z" fill="#f99076" />
              <path d="M39 9L39 24M78 8L79 23M36 45h5m13 0h6m14 0h5M36 59h5m13 0h6" />
              <path d="M66 64Q57 44 79 47Q96 47 90 61Q87 70 69 67" stroke="#f4765f" strokeWidth="3.3" />
            </g>
            <path d="M6 49l7-1m-3-13 6 4m-6 21 5-5" stroke="#6eacbe" />
          </>
        )}
      </g>
    </svg>
  )
}

export function NotebookSketch() {
  return (
    <svg className="illustration guide-illustration" aria-hidden="true" viewBox="0 0 426 247">
      <g className="ink">
        {/* A single source, with three ways to revisit it. */}
        <g transform="translate(45 41) rotate(-7 68 84)">
          <path d="M7 8Q76 2 140 9L142 178Q70 174 6 179Z" fill="#facb67" />
          <path d="M4 2Q70 -2 135 2L136 170Q65 165 3 172Z" fill="#fffdf7" />
          <path d="M24 1Q26 80 23 169" stroke="#efaf9c" strokeWidth="1.5" />
          {Array.from({ length: 7 }, (_, i) => (
            <path key={i} d={`M13 ${16 + 22 * i} q-25 -7 -14 9`} />
          ))}
          <path d="M37 31Q72 27 111 30" stroke="#ffda71" strokeWidth="13" />
          <path d="M36 28Q78 25 116 29M36 51L115 49M36 62Q65 62 81 61" />
          <path d="M39 115L38 80M38 114L105 112M43 106Q59 92 71 96T101 78" />
          <path d="M95 77l9-2 -1 9" />
          <circle cx="71" cy="96" r="4.5" fill="#ff8a72" />
          <path d="M37 134L115 132M38 145L98 144" />
        </g>
        <path
          d="M204 111Q234 72 281 49M208 127Q253 123 306 125M203 145Q238 177 275 192"
          stroke="var(--ink)"
          strokeDasharray="4 8"
        />
        <path d="M271 45l13 1 -6 12M298 117l11 8 -10 7M270 182l9 12 -14 3" stroke="var(--ink)" />
        <g transform="translate(304 9) rotate(8 35 34)">
          <path d="M3 43C-1 -8 69 -10 66 44" fill="none" stroke="var(--ink)" strokeWidth="4" />
          <path d="M12 38Q9 10 35 10T58 38" stroke="var(--ink)" />
          <path d="M-1 43Q0 33 16 34L18 64Q2 66 0 57ZM68 43Q65 32 53 34L51 64Q67 67 68 55Z" fill="#91d9c9" />
          <path d="M26 42v9m9-18v26m9-19v13" stroke="var(--focus)" strokeWidth="3.5" />
        </g>
        <g transform="translate(331 93) rotate(-4 39 30)">
          <path d="M2 10Q2 1 12 1L72 3Q80 3 79 12L78 51Q78 60 68 60L10 59Q1 59 1 49Z" fill="#ff9a83" />
          <path d="M32 16L33 44 56 30Z" fill="#fffdf7" />
        </g>
        <g transform="translate(295 164) rotate(7 39 36)">
          <path d="M3 4L63 1 66 70 2 73Z" fill="#acbff1" />
          <path d="M12 1L74 1 73 65 11 68Z" fill="#fffdf7" />
          <path d="M22 19l5 5 9-12m-14 24 5 5 9-12" stroke="#23806f" strokeWidth="3" />
          <path d="M44 19L62 18M45 36L63 35M44 52h16" />
          <circle cx="28" cy="53" r="4.7" fill="#ffdc72" />
        </g>
        <path
          d="M30 30l-9-13m21 5-1-11M22 41 7 37M385 184l11-7m-8 17 13 2"
          stroke="var(--focus)"
          strokeWidth="3.5"
        />
      </g>
    </svg>
  )
}

export function CourseSketch() {
  return (
    <svg aria-hidden="true" viewBox="0 0 440 255" className="illustration" xmlns="http://www.w3.org/2000/svg">
      <g className="ink">
        <path d="M43 200q26 21 80 28t137-4q76-7 119-24" opacity=".25" strokeDasharray="2 8" />
        <g transform="translate(90 90) rotate(-5 137 68)">
          <path d="M12 80 29 25Q83 14 133 40 190 4 252 16l25 76-137 39L9 101Z" fill="#92cadc" />
          <path d="M10 94 29 20 140 41l109-30 22 72-131 40Z" fill="#ffedbe" />
          <path d="M18 85 36 11q59-3 103 30 41-27 100-32l24 66q-70-2-122 40Q76 80 18 85Z" fill="#fffefb" />
          <path d="M22 82q61-6 116 27l1-68Q110 7 43 1Z" fill="#fffdf4" />
          <path d="M139 41Q170-3 231-6l25 74q-64 4-115 41Z" fill="#fffdf4" />
          <path d="M59 26q30 1 57 18M56 40q27 0 61 18M52 55q41 6 56 16" strokeWidth="2.3" />
          <path d="M54 40q27 0 61 18" stroke="#ffd363" strokeWidth="10" opacity=".6" />
          <path d="m157 51q29-24 62-28M159 65q38-26 65-28M162 78q31-20 47-20" />
          <path d="M159 51q32-24 60-27" stroke="#81d8c5" strokeWidth="9" opacity=".52" />
          <path d="m80 90 23 6-6 32-10-12-15 5Z" fill="#ff8e77" />
          <path d="m159 53 7 3M184 104l42-12 23-5M54 94l20 4" strokeWidth="1.7" />
        </g>
        <g transform="translate(6 27) rotate(-11 62 56)">
          <path d="M26 20h78v77Q75 94 28 99Z" fill="#bce8d8" />
          <path d="m20 14 80-2q1 53 0 77l-81 4Q21 53 20 14Z" fill="#fffdf8" />
          <path d="M31 54Q50 53 85 52M32 64q22-2 52-1M31 75h36" strokeWidth="2" />
          <path d="M52 21V9q0-14 11-10 6 1 5 9v13q-1 8-8 5-3-1-3-6V9" strokeWidth="2.25" />
        </g>
        <path
          d="M108 50q35-29 54 3t26 7q4-16-14-10t28 34m-3-11 5 13-14 1"
          strokeDasharray="4 6"
          strokeWidth="2.15"
        />
        <g transform="translate(344 34) rotate(9 33 47)">
          <path d="M15 20 65 15 67 77Q45 85 0 86l-1-73 16-1Z" fill="#fdd675" />
          <path d="M-7 10Q28 7 59 5L58 71-5 74Z" fill="#fffefa" />
          <path d="M-6 10 59 5l-1 18-64 3Z" fill="#fe9480" />
          <path d="M6 3v13M45 0v13M7 41h5m10 0h5m10-1h6M7 54h5m10 0h5m10-1h6" />
          <path d="M30 53Q35 42 46 45T51 58Q44 66 36 62T30 53Z" stroke="#ec6953" />
        </g>
        <path d="M323 52q-25-12-30 8t-36 2m6 9-8-10 13-3" strokeDasharray="4 6" strokeWidth="2" />
        <path d="M220 22q0 15-13 17 14 3 15 15 3-14 17-15-13-4-19-17Z" fill="#ffda6e" />
        <path
          d="M58 142l6 10m-22 4 14 5m-11 13h9M377 158l13-9m-7 20 16-2m-19 11 10 6"
          stroke="#f2745d"
          strokeWidth="3.1"
        />
      </g>
      <text className="pen" x="46" y="68" transform="rotate(-11 49 66)" style={{ fontSize: 17 }}>
        Notes
      </text>
    </svg>
  )
}

export function WeekSketch() {
  return (
    <svg aria-hidden="true" viewBox="0 0 284 154" className="illustration" xmlns="http://www.w3.org/2000/svg">
      <g className="ink">
        <path d="M19 137q82 3 237-2" strokeDasharray="3 8" opacity=".26" />
        <g transform="rotate(-5 118 82)">
          <path d="M51 33h163l1 103-163-3Z" fill="#92ceba" />
          <path d="M44 26q85-3 163 1l1 103-162-4Z" fill="#fffdf7" />
          <path d="M44 26q85-3 163 1v22q-78-3-163-1Z" fill="#ff8d75" />
          <path d="M67 36V19m41 17V17m40 20V18m38 19V20" strokeWidth="4.3" />
          <path
            d="M56 73h139M57 94h137M84 58v57m37-56v56m36-56v56"
            strokeWidth="1.6"
            strokeDasharray="4 5"
            opacity=".34"
          />
          <path
            d="M62 61l6 6 11-14m10 32 6 5 11-14M134 107l5 4 8-12"
            stroke="var(--green)"
            strokeWidth="3.3"
          />
          <path d="M129 61q10-10 24 1t-12 12-12-14" stroke="#f17961" strokeWidth="3.2" />
          <path d="M61 104h14m20-42 13-1m61 2h14" stroke="#edc046" strokeWidth="5" />
        </g>
        <g transform="translate(174 79) rotate(9 26 33)">
          <path d="M2 1 68 0v43L51 62H0Z" fill="#ffe495" />
          <path d="M68 43h-15l-2 19" fill="#fff9e4" />
          <path d="M16 23h32m-31 12 22-1" />
        </g>
        <path d="M234 59l11-5m-20-7 7-10m3 34h14" stroke="var(--coral)" strokeWidth="3.5" />
        <path d="M21 45q-1 11-11 13 10 1 12 13 3-11 12-14-11-1-13-12Z" fill="#ffcd68" />
      </g>
    </svg>
  )
}

export function PaperSketch() {
  return (
    <svg aria-hidden="true" viewBox="0 0 284 154" className="illustration" xmlns="http://www.w3.org/2000/svg">
      <g className="ink">
        <path d="M27 137q116 1 224-1" strokeDasharray="3 8" opacity=".26" />
        <g transform="rotate(-8 130 68)">
          <path d="M61 18 189 19 194 135 62 130Z" fill="#9cd5e4" />
          <path d="M70 11 197 18 197 128 74 126Z" fill="#ffffff" />
          <path d="M79 7 209 20 202 125 80 116Z" fill="#fffdfa" />
          <path d="M97 30q31 2 74 6" stroke="#ffd462" strokeWidth="8" />
          <path d="M97 30q31 2 74 6m-73 14 63 4m-47 15 49 5m-47 14 48 4" strokeWidth="2.3" />
          <path d="m96 62-1 9 9 2 1-10Zm0 20-1 10 9 1 1-10Z" strokeWidth="2" />
          <path d="m96 66 5 5 10-12" stroke="var(--green)" strokeWidth="3.1" />
        </g>
        <g transform="translate(50 77) rotate(21)">
          <path d="M-7-36h14l1 80L1 61-7 44Z" fill="#ffdc76" />
          <path d="M-7 44H8L1 61Z" fill="#fff9e9" />
          <path d="M-7-35v-8q7-11 14 0v8Z" fill="#ff8e72" />
          <path d="M0-29v72M-7-29H7" />
        </g>
        <g transform="translate(208 95) rotate(9)">
          <path d="M-5-37v-10H6v10m-14-9V-51H8v5M24-28l7-8 6 6-7 8" fill="#f9ce67" />
          <path d="M-36 0C-38-46 36-53 37-1 37 47-36 53-36 0Z" fill="#ff8e77" />
          <circle r="28" fill="#fffdf6" />
          <path d="M0-20V1L14 9M-23 0h4M19 0h4M0 19v4" />
          <circle r="2.8" fill="var(--ink)" />
        </g>
        <path d="m238 43 9-12m2 21 14-4m-6 16 12 1" stroke="#ed7059" strokeWidth="3.3" />
      </g>
    </svg>
  )
}

export function GuidanceSketch() {
  return (
    <svg aria-hidden="true" viewBox="0 0 440 258" className="illustration" xmlns="http://www.w3.org/2000/svg">
      <g className="ink">
        <path d="M49 220q109 8 324-2" strokeDasharray="2 9" opacity=".22" />
        <g transform="rotate(-7 197 131)">
          <path d="M100 30Q93 35 99 207L330 203 328 34Z" fill="#a7dae8" />
          <path d="M92 21q101-3 224 6l3 169q-142 1-221 2Q91 111 92 21Z" fill="#fffef9" />
          <path
            d="M114 36l7 144m14-140 7 140m15-140 7 140m15-140 7 140m15-140 7 140m15-140 7 140m15-140 7 140m15-140 7 140m15-140 7 140M107 49h191M108 72h189M110 95h192M109 118h190M111 141h190M114 164h185"
            opacity=".12"
            stroke="#5686ac"
            strokeWidth="1.5"
          />
          <path d="M107 56l-19-1m18 27H88m21 26-20-1m22 28H91m20 26H93" strokeWidth="4.5" />
          <path d="M137 63q7 49 6 80h94l-7-5m7 5-6 6m-99-79 5-9 6 8" strokeWidth="2.6" />
          <path d="M149 78q10 53 37 47t44-54" strokeWidth="4" stroke="#e96049" />
          <path d="M216 102v40m-71-40h70" strokeDasharray="4 6" strokeWidth="2" />
          <circle cx="216" cy="102" r="6.5" fill="#ffda6d" />
          <path d="M216 84q24-4 21 20t-29 18q-22-4-13-25 6-12 23-16" stroke="#25856c" />
          <path d="M155 169q17-1 35 0m19 0h60" strokeWidth="2" />
        </g>
        <g transform="rotate(4 326 86)">
          <path
            d="M254 48q-1-20 19-20l106-1q18 1 17 21l-2 46q0 16-16 16l-72-2-25 19 4-20h-15q-17 0-16-17Z"
            fill="#bdebd8"
          />
          <path d="M284 122q-17 12-40-2m8-5-11 3 5 10" strokeWidth="2.1" />
          <path d="M281 89q41-4 87 0" stroke="#2c947b" strokeWidth="2.4" />
        </g>
        <g transform="translate(328 174) rotate(51)">
          <path d="M-10-45h20v83L0 63-11 38Z" fill="#ffd769" />
          <path d="M-11 38 10 38 0 63Z" fill="#fff4d4" />
          <path d="M-3 54h6L0 63Z" fill="var(--ink)" />
          <path d="M-10-42v-9q0-8 10-8t10 8v9Z" fill="#f78c75" />
          <path d="M-10-34h20M0-32v68" />
        </g>
        <path d="M44 61l13 7M62 41l7 16M37 82l14-1" stroke="#ed7055" strokeWidth="3.5" />
        <path d="M63 142q2 13-13 17 14 3 14 15 4-14 16-16-12-3-17-16Z" fill="#ffcf60" />
      </g>
      <text
        className="pen"
        x="326"
        y="76"
        textAnchor="middle"
        transform="rotate(3 326 76)"
        style={{ fontSize: 27 }}
      >
        This step
      </text>
    </svg>
  )
}

export function SourcesSketch() {
  return (
    <svg aria-hidden="true" viewBox="0 0 440 274" className="illustration" xmlns="http://www.w3.org/2000/svg">
      <g className="ink">
        <path d="M45 230Q105 236 126 234M343 226l55 2" strokeDasharray="2 8" opacity=".23" />
        <g transform="rotate(-7 167 123)">
          <path d="M61 52h198l-9 155H66Z" fill="#a9e2cd" />
          <path d="M71 42 263 44 263 197 72 195Z" fill="#fffcf2" />
          <path d="M85 26 251 34 275 59 270 189 86 186Z" fill="#fffefa" />
          <path d="M251 34 250 56 275 59Z" fill="#fff0c1" />
          <path
            d="M104 49Q149 47 190 54m-84 13q81-1 124 5m-124 14h52m-50 24q71-1 140 7m-141 11 78 3m-78 18q68-1 103 3"
            strokeWidth="2.7"
          />
          <path d="M103 111q70-2 138 5" stroke="#ffd665" strokeWidth="13" opacity=".62" />
          <path d="M101 164q40 0 52 2" strokeWidth="2" stroke="#6b6a65" />
        </g>
        <g transform="translate(262 101) rotate(-4)">
          <path d="M43 46 64 67 74 56 51 36Z" fill="#ffcc64" />
          <path d="M57 68 72 52l49 44q10 9 1 19-9 9-20-1Z" fill="#f68c73" />
          <path d="M70 79 84 64m-8 22 15-16" strokeWidth="2" />
          <path d="M-65 0C-65-77 42-88 64-17 87 72-65 109-65 0Z" fill="#a6d8e5" />
          <circle r="55" fill="#fffcf7" />
          <path d="M-39-20q37-4 74-2M-41-2q51-4 78 0m-78 17q44 0 64-1" strokeWidth="3.6" />
          <path d="M-46-1q41-7 86-2" stroke="#ffcd58" strokeWidth="14" opacity=".59" />
          <path d="M-16-41q19-8 37 2" strokeWidth="4" stroke="#acd9e7" />
        </g>
        <path d="M38 134q-12-2-17-14m10-3-4-11M48 116l2-14" stroke="#f4765e" strokeWidth="3" />
        <path d="M353 61q-1 18-15 19 13 1 17 17 2-14 16-17-15-3-18-19Z" fill="#ffce65" />
        <path d="M304 221Q324 197 285 174m4 12-7-13 15 1" stroke="#1d765e" strokeWidth="2.4" />
      </g>
      <text
        className="pen"
        x="218"
        y="244"
        fill="var(--green)"
        textAnchor="middle"
        style={{ fontSize: 23 }}
        transform="rotate(-4 218 244)"
      >
        Check the passage
      </text>
    </svg>
  )
}
