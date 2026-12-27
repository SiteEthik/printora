export default function Press() {
  return (
    <svg className="press" viewBox="0 0 600 490" fill="none" aria-hidden="true">
      <defs>
        <pattern id="grain" width="6" height="6" patternUnits="userSpaceOnUse">
          <circle cx="2" cy="2" r="1.1" fill="#422d25" opacity=".22" />
        </pattern>
        <linearGradient id="lid" x2="0" y2="1">
          <stop stopColor="#ff9a5f" />
          <stop offset="1" stopColor="#ff682b" />
        </linearGradient>
        <linearGradient id="body" x2="0" y2="1">
          <stop stopColor="#ff7742" />
          <stop offset="1" stopColor="#fb5117" />
        </linearGradient>
        <linearGradient id="paper" x2="0" y2="1">
          <stop stopColor="#bab6a9" />
          <stop offset=".25" stopColor="#fffdf4" />
        </linearGradient>
      </defs>
      <circle cx="301" cy="234" r="217" fill="#ffe6cf" />
      <circle cx="301" cy="234" r="217" fill="url(#grain)" />
      <g
        stroke="#242322"
        strokeWidth="3.5"
        strokeLinejoin="round"
        strokeLinecap="round"
      >
        <path
          fill="#242322"
          d="M64 352L449 327L559 373L167 436Z"
          opacity=".11"
          stroke="none"
        />
        <g transform="rotate(-6 300 245)">
          <path d="M148 255H459V370H148Z" fill="#222" />
          <rect
            x="138"
            y="119"
            width="320"
            height="80"
            rx="14"
            fill="#3b3939"
          />
          <path d="M183 171L155 43H410L437 171" fill="#fffef8" />
          <path d="M183 171L172 30H428L438 171" fill="#fffef8" />
          <g strokeWidth="6">
            <path d="M201 58h88m-85 16h49" />
            <path d="M206 100h196m-194 15h196" opacity=".24" />
          </g>
          {["#18bec0", "#ef6689", "#ffcf42", "#242322"].map((c, i) => (
            <rect
              key={c}
              x={335 + i * 17}
              y={53}
              width="14"
              height="23"
              stroke="none"
              fill={c}
            />
          ))}
          <path
            d="M78 231L126 154Q133 144 151 144H460Q475 144 484 158L526 228"
            fill="url(#lid)"
          />
          <path d="M143 169H462" strokeWidth="10" />
          <path d="M150 167H455" stroke="#fff9e8" strokeWidth="3" />
          <rect
            x="74"
            y="207"
            width="456"
            height="148"
            rx="24"
            fill="url(#body)"
          />
          <path
            d="M84 232Q84 217 102 217H500"
            stroke="#ffa676"
            strokeWidth="5"
          />
          <rect x="106" y="239" width="61" height="22" rx="11" fill="#2c2b2b" />
          <circle cx="120" cy="250" r="5" stroke="none" fill="#80f6ac" />
          <path d="M141 250h14" stroke="#eee" />
          {[442, 467, 492].map((x) => (
            <circle key={x} cx={x} cy="249" r="8" fill="#fff5df" />
          ))}
          <rect
            x="123"
            y="281"
            width="355"
            height="74"
            rx="14"
            fill="#3c3837"
          />
          <rect x="141" y="299" width="320" height="23" rx="8" fill="#171716" />
          <path d="M160 312H442L492 411H108Z" fill="#242322" />
          <path
            d="M166 312H436Q440 391 503 445H200Q152 397 166 312Z"
            fill="url(#paper)"
          />
          <g stroke="none">
            <path d="M183 332H270L301 424H210Q182 391 183 332" fill="#168f93" />
            <circle cx="226" cy="361" r="19" fill="#ffda50" />
            <path d="M235 424L298 332H378L321 424Z" fill="#ff6631" />
            <path d="M319 424Q324 347 410 346L446 424" fill="#f197c1" />
            <path d="M381 424L409 354L457 424" fill="#242322" />
          </g>
        </g>
        <path
          d="M42 133l38 20m3-65 23 40m423 19 28-25m-7 54 32-4"
          strokeWidth="6"
        />
        <path
          d="M493 30Q496 63 524 65Q497 68 493 99Q490 68 461 65Q490 61 493 30Z"
          fill="#ffce48"
        />
        <path
          d="M65 376Q66 401 89 404Q66 406 65 430Q61 406 42 404Q62 401 65 376Z"
          fill="#16b3ac"
        />
      </g>
    </svg>
  );
}
