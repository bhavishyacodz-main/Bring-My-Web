import { useId } from "react";

// Inline artwork so the private preview needs no hosted assets or network calls.
export function Vehicle({ compact = false }: { compact?: boolean }) {
  const uid = useId().replace(/[^a-z0-9]/gi, "");
  return (
    <svg viewBox="0 0 360 147" aria-hidden="true" className="ra-car">
      <defs>
        <linearGradient id={uid + "paint"} x2="0" y2="1">
          {(compact
            ? ["#ffb793", "#fa7846", "#db461c", "#ff9961", "#882813"]
            : ["#fff", "#f0f7f7", "#bcced1", "#f8fffe", "#859da0"]
          ).map((color, i) => (
            <stop key={i} offset={i / 4} stopColor={color} />
          ))}
        </linearGradient>
        <linearGradient id={uid + "glass"} x1="0" x2=".5" y2="1">
          <stop stopColor="#769395" />
          <stop offset="1" stopColor="#14292e" />
        </linearGradient>
      </defs>
      <ellipse cx="179" cy="128" rx="160" ry="8" fill="#001918" opacity=".26" />
      <g transform={compact ? "translate(20 9) scale(.89 .92)" : undefined}>
        <path fill="#142327" d="M24 83h307l-4 31-24 6H46l-22-8Z" />
        <path
          fill={"url(#" + uid + "paint)"}
          stroke="#29444b"
          d={
            compact
              ? "M21 101 24 64 47 30Q53 20 150 21 193 20 244 59L310 73 332 92 334 112 306 115H39L20 107Z"
              : "M21 102 23 64 32 33 24 26Q82 16 170 20 193 20 250 55L314 65 330 76 335 111 315 114H38L21 107Z"
          }
        />
        <path d="M38 32Q110 20 171 25Q189 25 244 59L45 56Z" fill={"url(#" + uid + "glass)"} />
        <path d="M49 32 61 54M125 26 127 57M179 27 184 58" stroke="#16282c" strokeWidth="8" />
        <path d="m63 32 29 22H76L54 33m80-4 36 26h-21l-20-22" fill="#fff" opacity=".15" />
        <path
          fill="none"
          d="M50 69 299 68M125 59l2 45h111l2-44M75 58l6 12 31 34h17"
          stroke="#375157"
          opacity=".5"
        />
        <path d="M20 66h37l-8 9H21z" fill="#f34b27" />
        <path d="M289 71h34l5 10h-15z" fill="#fffce0" stroke="#72848a" />
        <path
          fill="#1b2e31"
          d="M28 101 15 94v17l28 8a38 38 0 0 1 74-9h118a38 38 0 0 1 75 7l28-5-4-25h-9l1 16-12 1a42 42 0 0 0-82 2H120a42 42 0 0 0-82-2z"
        />
        <path d="M87 63h11m44 0h11m67-2h12" stroke="#344b50" strokeWidth="3" strokeLinecap="round" />
        <rect x="211" y="52" width="19" height="9" rx="4" fill="#10262e" />
        {[79, 273].map((x) => (
          <g key={x} transform={"translate(" + x + " 109)"}>
            <circle r="30" fill="#112025" />
            <circle r="20" fill="#45565c" stroke="#bbcacc" strokeWidth="2" />
            {Array.from({ length: 7 }, (_, i) => (
              <path
                key={i}
                d="M-2-18h6L1-3h-4z"
                transform={"rotate(" + (i * 360) / 7 + ")"}
                fill="#e7efef"
              />
            ))}
            <circle r="6" fill="#101f22" stroke="#eee" />
          </g>
        ))}
      </g>
    </svg>
  );
}
export function Panorama() {
  return (
    <svg viewBox="0 0 740 280" className="ra-hills" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
      <circle cx="525" cy="127" r="94" fill="#ffd68b" />
      <path d="M0 197 204 89 330 171 416 118 488 160 642 60 740 116V280H0" fill="#65958a" />
      <path d="M0 221 233 147 396 205 485 156 569 176 740 103V280H0" fill="#356b65" />
      <path d="M0 229 102 213 264 225 407 200 492 213 740 166V280H0" fill="#163f3c" />
      {[375, 399, 425, 663, 697, 725].map((x, i) => (
        <path
          key={x}
          transform={"translate(" + x + " 208) scale(" + ((i % 3) + 0.9) * 0.54 + ")"}
          fill="#133d36"
          d="M-16 0 0-60 16 0Z"
        />
      ))}
      <path d="M0 251 740 215v65H0" fill="#224644" />
      <path d="M0 280 740 244" stroke="#fff6c3" strokeWidth="3" strokeDasharray="54 28" opacity=".6" />
    </svg>
  );
}
