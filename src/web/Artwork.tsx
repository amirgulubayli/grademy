export function Doodles() {
  return (
    <>
      <svg id="curve" className="doodle" viewBox="0 0 212 198" aria-hidden="true">
        <g className="ink">
          <path
            strokeDasharray="3 7"
            opacity=".26"
            d="M17 53H184M17 90H184M17 128H184M17 165H184M60 36V178M99 36V178M138 36V178M177 36V178"
          />
          <path d="M14 131Q98 128 189 133M181 126L191 133 181 139M66 175Q65 93 70 21M62 32L70 19 77 31" />
          <path stroke="#ed795f" strokeWidth="5.7" d="M23 50C34 90 45 140 79 149S147 125 169 33" />
          <circle cx="153" cy="83" r="6.5" fill="#ffdc69" />
          <path d="M152 95L152 132M146 83L72 83" strokeDasharray="5 7" opacity=".64" />
          <path d="M172 22L179 10M180 33L195 29" stroke="#ed795f" strokeWidth="3.4" />
        </g>
        <text x="90" y="51" transform="rotate(5 90 51)" className="hand" style={{ fontSize: 33 }}>
          f(x)
        </text>
        <text x="181" y="156" className="hand">
          x
        </text>
      </svg>
      <svg id="orbit" className="doodle" viewBox="0 0 200 195" aria-hidden="true">
        <g className="ink" transform="translate(98 100)">
          <ellipse rx="81" ry="29" transform="rotate(-25)" />
          <ellipse rx="81" ry="29" transform="rotate(35)" />
          <ellipse rx="81" ry="29" transform="rotate(95)" />
          <path d="M-15 4Q-20-10-5-14Q12-19 16-3Q18 14 1 16Q-10 17-15 4Z" fill="#ffce66" />
          <circle cx="-53" cy="-53" r="7.9" fill="#fe8b74" />
          <circle cx="69" cy="-38" r="8.4" fill="#93d7ee" />
          <circle cx="-11" cy="80" r="7" fill="#b9e8cb" />
          <path d="M59 48Q60 67 46 67Q58 67 60 83Q62 69 74 67Q62 66 59 48Z" fill="#ffce66" />
          <path d="M-57 52l-9 9m-5-19-12 4M39-68l6-11" stroke="#ee8669" strokeWidth="3.4" />
        </g>
      </svg>
    </>
  )
}
export function Marker() {
  return (
    <svg viewBox="0 0 200 95" preserveAspectRatio="none" aria-hidden="true">
      <path d="M2 47Q66 38 190 43L186 53 199 54 190 68Q154 68 3 77L8 63 0 62Z" fill="#ffd666" opacity=".64" />
      <path
        d="M5 88Q78 74 183 79M76 90Q124 82 168 85"
        fill="none"
        stroke="#f3775c"
        strokeWidth="4.2"
        strokeLinecap="round"
      />
    </svg>
  )
}
