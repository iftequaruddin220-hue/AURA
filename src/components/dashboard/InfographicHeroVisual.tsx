import React from 'react';
import {
  Users,
  Cloud,
  Flame,
  Plane,
  DollarSign,
  Target,
  Activity,
  Armchair,
} from 'lucide-react';
import {
  InfographicCalloutMetric,
  InfographicHeroStyle,
  InfographicPalette,
} from '../../lib/infographicEngine';

interface InfographicHeroVisualProps {
  heroStyle: Exclude<InfographicHeroStyle, 'auto'>;
  palette: InfographicPalette;
  selectedEntity: string;
  callouts: InfographicCalloutMetric[];
}

function CalloutIcon({
  iconKey,
  color,
}: {
  iconKey: InfographicCalloutMetric['iconKey'];
  color: string;
}) {
  const props = { className: 'w-4 h-4 shrink-0', style: { color } };
  switch (iconKey) {
    case 'capacity':
      return <Armchair {...props} />;
    case 'emissions':
      return <Cloud {...props} />;
    case 'efficiency':
      return <Flame {...props} />;
    case 'duration':
      return <Plane {...props} />;
    case 'revenue':
      return <DollarSign {...props} />;
    case 'users':
      return <Users {...props} />;
    case 'target':
      return <Target {...props} />;
    default:
      return <Activity {...props} />;
  }
}

function renderAviationSvg(entityLabel: string, palette: InfographicPalette) {
  const liveryText = (entityLabel && entityLabel !== 'ALL' ? entityLabel : 'AURA AIR')
    .toUpperCase()
    .slice(0, 14);
  const words = liveryText.split(' ');
  const firstWord = words[0] || liveryText;
  const secondWord = words.slice(1).join(' ');

  return (
    <svg
      viewBox="0 0 860 360"
      className="w-full h-full select-none"
      role="img"
      aria-label={`${liveryText} aircraft analytics graphic`}
    >
      <defs>
        <linearGradient id="fuselageGrad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#FFFFFF" />
          <stop offset="52%" stopColor="#F8FAFC" />
          <stop offset="78%" stopColor="#DCE3EC" />
          <stop offset="100%" stopColor="#94A3B8" />
        </linearGradient>
        <linearGradient id="bellyGrad" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor={palette.heroPrimary} />
          <stop offset="60%" stopColor={palette.heroPrimary} />
          <stop offset="100%" stopColor={palette.accentDark} />
        </linearGradient>
        <linearGradient id="tailGrad" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor={palette.heroPrimary} />
          <stop offset="58%" stopColor={palette.heroPrimary} />
          <stop offset="100%" stopColor="#0F172A" />
        </linearGradient>
        <linearGradient id="engineGrad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#FFFFFF" />
          <stop offset="55%" stopColor="#E2E8F0" />
          <stop offset="100%" stopColor="#64748B" />
        </linearGradient>
        <linearGradient id="wingGrad" x1="0" y1="0" x2="1" y2="0.4">
          <stop offset="0%" stopColor="#F8FAFC" />
          <stop offset="65%" stopColor="#CBD5E1" />
          <stop offset="100%" stopColor="#94A3B8" />
        </linearGradient>
        <radialGradient id="groundShadow" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#0F172A" stopOpacity="0.22" />
          <stop offset="70%" stopColor="#0F172A" stopOpacity="0.08" />
          <stop offset="100%" stopColor="#0F172A" stopOpacity="0" />
        </radialGradient>
        <clipPath id="fuselageClip">
          <path d="M98,218 C114,186 156,164 226,162 L614,162 C686,162 742,175 786,192 C796,196 798,204 788,209 C740,231 654,244 550,248 L210,248 C154,248 112,240 98,228 C93,224 94,221 98,218 Z" />
        </clipPath>
      </defs>

      {/* Soft Studio Floor Shadow */}
      <ellipse cx="445" cy="300" rx="330" ry="20" fill="url(#groundShadow)" />

      {/* Far Wing (behind fuselage) */}
      <path
        d="M368,172 L456,118 L474,118 L422,176 Z"
        fill="#CBD5E1"
        stroke="#94A3B8"
        strokeWidth="0.8"
      />
      <path d="M454,118 L478,94 L486,96 L472,120 Z" fill={palette.heroSecondary} />

      {/* Horizontal Rear Stabilizer */}
      <path d="M722,190 L804,166 L818,170 L756,204 Z" fill="#CBD5E1" stroke="#94A3B8" strokeWidth="0.8" />

      {/* Vertical Tail Fin */}
      <path
        d="M622,166 L732,48 C739,41 752,42 758,48 L774,64 L734,188 Z"
        fill="url(#tailGrad)"
      />
      {/* Sweeping Tail Accent Ribbon */}
      <path
        d="M648,166 L736,52 L750,52 L696,168 Z"
        fill="#FFFFFF"
        opacity="0.94"
      />
      <path
        d="M666,166 L744,58 L758,64 L710,170 Z"
        fill={palette.heroSecondary}
      />
      {/* Tail Star / Crest Motif */}
      <polygon
        points="726,84 731,97 745,97 734,105 738,118 726,110 714,118 718,105 707,97 721,97"
        fill={palette.heroSecondary}
        stroke="#FFFFFF"
        strokeWidth="1.5"
      />

      {/* Landing Gear Assemblies */}
      {/* Nose Gear */}
      <g>
        <line x1="176" y1="244" x2="176" y2="284" stroke="#475569" strokeWidth="5" strokeLinecap="round" />
        <line x1="176" y1="258" x2="192" y2="245" stroke="#64748B" strokeWidth="3" />
        <circle cx="171" cy="288" r="10" fill="#1E293B" />
        <circle cx="171" cy="288" r="4.5" fill="#94A3B8" />
        <circle cx="182" cy="288" r="10" fill="#0F172A" />
        <circle cx="182" cy="288" r="4.5" fill="#CBD5E1" />
      </g>
      {/* Main Gear */}
      <g>
        <line x1="452" y1="246" x2="452" y2="286" stroke="#475569" strokeWidth="6" strokeLinecap="round" />
        <line x1="472" y1="246" x2="472" y2="286" stroke="#334155" strokeWidth="6" strokeLinecap="round" />
        <circle cx="446" cy="290" r="12" fill="#1E293B" />
        <circle cx="446" cy="290" r="5" fill="#94A3B8" />
        <circle cx="460" cy="290" r="12" fill="#0F172A" />
        <circle cx="460" cy="290" r="5" fill="#CBD5E1" />
        <circle cx="478" cy="290" r="12" fill="#0F172A" />
        <circle cx="478" cy="290" r="5" fill="#CBD5E1" />
      </g>

      {/* Main Fuselage Body */}
      <path
        d="M98,218 C114,186 156,164 226,162 L614,162 C686,162 742,175 786,192 C796,196 798,204 788,209 C740,231 654,244 550,248 L210,248 C154,248 112,240 98,228 C93,224 94,221 98,218 Z"
        fill="url(#fuselageGrad)"
        stroke="#CBD5E1"
        strokeWidth="1"
      />

      {/* Clipped Livery & Belly Stripes */}
      <g clipPath="url(#fuselageClip)">
        <path d="M120,231 L790,221 L790,255 L120,255 Z" fill="url(#bellyGrad)" />
        <path d="M210,226 C380,226 575,217 778,204 L782,212 C575,225 380,233 210,233 Z" fill={palette.heroSecondary} opacity="0.92" />
        {/* Nose Radome seam */}
        <path d="M122,190 Q116,216 128,242" fill="none" stroke="#94A3B8" strokeWidth="1" opacity="0.55" />
      </g>

      {/* Cockpit Windows */}
      <path
        d="M128,197 L154,187 L166,188 L163,200 L127,202 Z"
        fill="#0F172A"
      />
      <path
        d="M168,188 L181,191 L178,200 L165,200 Z"
        fill="#1E293B"
      />
      <path d="M132,196 L154,189" stroke="#93C5FD" strokeWidth="1.2" opacity="0.7" />

      {/* Cabin Windows Row */}
      <g fill="#334155" opacity="0.82">
        {Array.from({ length: 28 }).map((_, idx) => (
          <rect
            key={idx}
            x={218 + idx * 14.5}
            y={187}
            width={6.5}
            height={9}
            rx={3}
          />
        ))}
      </g>

      {/* Cabin Doors */}
      <rect x="192" y="182" width="15" height="33" rx="4" fill="none" stroke="#94A3B8" strokeWidth="1.2" />
      <rect x="196" y="188" width="7" height="9" rx="2.5" fill="#1E293B" />
      <rect x="636" y="182" width="13" height="28" rx="3.5" fill="none" stroke="#94A3B8" strokeWidth="1.2" />

      {/* Dynamic Entity Fuselage Livery Typography */}
      <text
        x="248"
        y="214"
        fontFamily="'Plus Jakarta Sans', sans-serif"
        fontWeight="800"
        fontStyle="italic"
        fontSize={liveryText.length > 10 ? '26' : '31'}
        letterSpacing="1.2"
        fill={palette.heroSecondary}
      >
        {firstWord}
        {secondWord ? (
          <tspan fill={palette.heroPrimary} fontWeight="700" dx="6">
            {secondWord}
          </tspan>
        ) : null}
      </text>

      {/* Near Swept Main Wing & Blended Winglet */}
      <path
        d="M372,226 L680,213 L774,200 L792,188 L798,192 L784,207 L684,224 L424,244 Z"
        fill="url(#wingGrad)"
        stroke="#94A3B8"
        strokeWidth="0.9"
      />
      {/* Winglet Tip */}
      <path
        d="M778,200 L822,160 L832,162 L794,204 Z"
        fill={palette.heroSecondary}
      />
      <path
        d="M784,197 L823,162 L827,163 L791,200 Z"
        fill="#FFFFFF"
        opacity="0.7"
      />

      {/* Turbofan Jet Engine (Foreground Left) */}
      <g>
        <path
          d="M366,228 L442,228 C464,228 476,238 476,254 C476,270 464,279 442,279 L366,279 Z"
          fill="url(#engineGrad)"
          stroke="#94A3B8"
          strokeWidth="1"
        />
        {/* Engine Intake Rim */}
        <ellipse cx="366" cy="253.5" rx="16" ry="25.5" fill="#CBD5E1" stroke="#64748B" strokeWidth="1.5" />
        <ellipse cx="367" cy="253.5" rx="12.5" ry="21" fill="#0F172A" />
        {/* Fan Spinner */}
        <ellipse cx="369" cy="253.5" rx="4.5" ry="6.5" fill="#94A3B8" />
        <ellipse cx="368" cy="253.5" rx="2" ry="3" fill="#FFFFFF" />
        {/* Exhaust Cone */}
        <path d="M474,240 L506,246 L506,262 L474,268 Z" fill="#475569" />
        <path d="M506,248 L518,254 L506,260 Z" fill="#94A3B8" />
        {/* Engine Livery Brand Mark */}
        <text
          x="394"
          y="258"
          fontFamily="'Plus Jakarta Sans', sans-serif"
          fontWeight="800"
          fontSize="11"
          letterSpacing="0.6"
          fill={palette.heroSecondary}
        >
          {firstWord.slice(0, 8)}
        </text>
      </g>
    </svg>
  );
}

function renderDomainSculptureSvg(
  heroStyle: Exclude<InfographicHeroStyle, 'auto' | 'aviation'>,
  entityLabel: string,
  palette: InfographicPalette
) {
  const badge = (entityLabel && entityLabel !== 'ALL' ? entityLabel : 'ALL ENTITIES')
    .toUpperCase()
    .slice(0, 16);

  if (heroStyle === 'logistics') {
    return (
      <svg viewBox="0 0 860 360" className="w-full h-full select-none" role="img" aria-label={`${badge} logistics vessel graphic`}>
        <defs>
          <linearGradient id="hullGrad" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor={palette.heroPrimary} />
            <stop offset="100%" stopColor="#0F172A" />
          </linearGradient>
          <radialGradient id="waterShadow" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#0F172A" stopOpacity="0.18" />
            <stop offset="100%" stopColor="#0F172A" stopOpacity="0" />
          </radialGradient>
        </defs>
        <ellipse cx="430" cy="296" rx="320" ry="22" fill="url(#waterShadow)" />
        {/* Hull */}
        <path d="M120,235 L745,235 L710,285 L175,285 Z" fill="url(#hullGrad)" />
        <path d="M148,266 L724,266 L710,285 L175,285 Z" fill={palette.heroSecondary} />
        {/* Container Stacks */}
        <rect x="210" y="175" width="90" height="58" rx="4" fill={palette.ramp[0]} stroke="#fff" strokeWidth="2" />
        <rect x="304" y="175" width="90" height="58" rx="4" fill={palette.ramp[1]} stroke="#fff" strokeWidth="2" />
        <rect x="398" y="175" width="90" height="58" rx="4" fill={palette.ramp[2]} stroke="#fff" strokeWidth="2" />
        <rect x="492" y="175" width="90" height="58" rx="4" fill={palette.ramp[3]} stroke="#fff" strokeWidth="2" />
        <rect x="250" y="120" width="96" height="54" rx="4" fill={palette.ramp[2]} stroke="#fff" strokeWidth="2" />
        <rect x="350" y="120" width="96" height="54" rx="4" fill={palette.ramp[0]} stroke="#fff" strokeWidth="2" />
        <rect x="450" y="120" width="96" height="54" rx="4" fill={palette.ramp[1]} stroke="#fff" strokeWidth="2" />
        {/* Bridge Tower */}
        <path d="M602,94 L684,94 L694,235 L598,235 Z" fill="#FFFFFF" stroke="#CBD5E1" strokeWidth="2" />
        <rect x="612" y="112" width="60" height="16" rx="3" fill="#0F172A" />
        <rect x="636" y="64" width="16" height="30" rx="2" fill={palette.accent} />
        <text x="430" y="257" textAnchor="middle" fontFamily="'Plus Jakarta Sans', sans-serif" fontWeight="800" fontSize="18" letterSpacing="2" fill="#FFFFFF">
          {badge}
        </text>
      </svg>
    );
  }

  // Retail / Finance / SaaS clean architectural isometric sculpture
  return (
    <svg viewBox="0 0 860 360" className="w-full h-full select-none" role="img" aria-label={`${badge} executive analytics graphic`}>
      <defs>
        <linearGradient id="isoTop" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#FFFFFF" />
          <stop offset="100%" stopColor="#E2E8F0" />
        </linearGradient>
        <linearGradient id="isoAccent" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={palette.accent} />
          <stop offset="100%" stopColor={palette.accentDark} />
        </linearGradient>
        <radialGradient id="stageShadow" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#0F172A" stopOpacity="0.16" />
          <stop offset="100%" stopColor="#0F172A" stopOpacity="0" />
        </radialGradient>
      </defs>

      <ellipse cx="430" cy="296" rx="260" ry="24" fill="url(#stageShadow)" />

      {/* Base Isometric Platform */}
      <polygon points="430,174 645,234 430,294 215,234" fill="url(#isoTop)" stroke="#CBD5E1" strokeWidth="1.5" />
      <polygon points="215,234 430,294 430,308 215,248" fill="#CBD5E1" />
      <polygon points="645,234 430,294 430,308 645,248" fill="#94A3B8" />

      {/* Sculpted Data Towers */}
      {[
        { x: 290, h: 72, color: palette.ramp[4] },
        { x: 350, h: 108, color: palette.ramp[3] },
        { x: 410, h: 152, color: palette.ramp[1] },
        { x: 470, h: 126, color: palette.ramp[2] },
        { x: 530, h: 168, color: palette.ramp[0] },
      ].map((bar, idx) => (
        <g key={idx}>
          <rect
            x={bar.x}
            y={236 - bar.h}
            width="42"
            height={bar.h}
            rx="8"
            fill={bar.color}
            opacity="0.95"
          />
          <rect
            x={bar.x + 6}
            y={236 - bar.h + 8}
            width="10"
            height={Math.max(12, bar.h - 20)}
            rx="5"
            fill="#FFFFFF"
            opacity="0.18"
          />
        </g>
      ))}

      {/* Sweeping Performance Arc */}
      <path
        d="M275,186 C335,148 395,126 445,108 C495,90 545,68 590,56"
        fill="none"
        stroke="url(#isoAccent)"
        strokeWidth="5"
        strokeLinecap="round"
      />
      <circle cx="590" cy="56" r="7" fill={palette.accent} stroke="#FFFFFF" strokeWidth="3" />

      {/* Entity Emblem Plate */}
      <rect x="320" y="246" width="220" height="30" rx="15" fill="#0F172A" />
      <text
        x="430"
        y="265"
        textAnchor="middle"
        fontFamily="'Plus Jakarta Sans', sans-serif"
        fontWeight="700"
        fontSize="12"
        letterSpacing="1.6"
        fill="#FFFFFF"
      >
        {badge}
      </text>
    </svg>
  );
}

export const InfographicHeroVisual: React.FC<InfographicHeroVisualProps> = ({
  heroStyle,
  palette,
  selectedEntity,
  callouts,
}) => {
  const c0 = callouts[0];
  const c1 = callouts[1];
  const c2 = callouts[2];
  const c3 = callouts[3];

  return (
    <div className="relative w-full min-h-[340px] lg:min-h-[380px] flex items-center justify-center">
      {/* Precision SVG Leader Lines & Glowing Anchor Pins (Desktop) */}
      <svg
        viewBox="0 0 800 380"
        preserveAspectRatio="none"
        className="hidden md:block absolute inset-0 w-full h-full pointer-events-none z-10"
        aria-hidden="true"
      >
        {c0 && (
          <>
            <line x1="215" y1="84" x2="275" y2="178" stroke={palette.accent} strokeWidth="1.4" strokeOpacity="0.65" />
            <circle cx="275" cy="178" r="7" fill={palette.accent} fillOpacity="0.2" />
            <circle cx="275" cy="178" r="3.5" fill={palette.accent} />
          </>
        )}

        {c1 && (
          <>
            <line x1="565" y1="78" x2="624" y2="148" stroke={palette.accent} strokeWidth="1.4" strokeOpacity="0.65" />
            <circle cx="624" cy="148" r="7" fill={palette.accent} fillOpacity="0.2" />
            <circle cx="624" cy="148" r="3.5" fill={palette.accent} />
          </>
        )}

        {c2 && (
          <>
            <line x1="295" y1="312" x2="368" y2="255" stroke={palette.accent} strokeWidth="1.4" strokeOpacity="0.65" />
            <circle cx="368" cy="255" r="7" fill={palette.accent} fillOpacity="0.2" />
            <circle cx="368" cy="255" r="3.5" fill={palette.accent} />
          </>
        )}

        {c3 && (
          <>
            <line x1="650" y1="304" x2="578" y2="236" stroke={palette.accent} strokeWidth="1.4" strokeOpacity="0.65" />
            <circle cx="578" cy="236" r="7" fill={palette.accent} fillOpacity="0.2" />
            <circle cx="578" cy="236" r="3.5" fill={palette.accent} />
          </>
        )}
      </svg>

      {/* Centerpiece Domain Illustration */}
      <div className="w-full max-w-[760px] aspect-[860/360] relative z-0 transition-transform duration-300">
        {heroStyle === 'aviation'
          ? renderAviationSvg(selectedEntity, palette)
          : renderDomainSculptureSvg(heroStyle, selectedEntity, palette)}
      </div>

      {/* Desktop Floating Callout Cards */}
      {c0 && (
        <div className="hidden md:flex items-center gap-3 bg-white/95 backdrop-blur-xs rounded-2xl px-4 py-3 shadow-[0_6px_24px_rgba(15,23,42,0.06)] border border-slate-200/70 absolute top-2 left-[8%] z-20 min-w-[176px]">
          <div
            className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0"
            style={{ backgroundColor: palette.accentSoft }}
          >
            <CalloutIcon iconKey={c0.iconKey} color={palette.accent} />
          </div>
          <div className="min-w-0">
            <div className="text-[11px] font-medium text-slate-500 truncate max-w-[130px]">{c0.label}</div>
            <div className="text-xl font-bold text-slate-900 tabular-nums leading-tight mt-0.5">
              {c0.formattedValue}
            </div>
          </div>
        </div>
      )}

      {c1 && (
        <div className="hidden md:flex items-center gap-3 bg-white/95 backdrop-blur-xs rounded-2xl px-4 py-3 shadow-[0_6px_24px_rgba(15,23,42,0.06)] border border-slate-200/70 absolute top-0 right-[14%] z-20 min-w-[186px]">
          <div
            className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0"
            style={{ backgroundColor: palette.accentSoft }}
          >
            <CalloutIcon iconKey={c1.iconKey} color={palette.accent} />
          </div>
          <div className="min-w-0">
            <div className="text-[11px] font-medium text-slate-500 truncate max-w-[145px]">{c1.label}</div>
            <div className="text-xl font-bold text-slate-900 tabular-nums leading-tight mt-0.5">
              {c1.formattedValue}
            </div>
          </div>
        </div>
      )}

      {c2 && (
        <div className="hidden md:flex items-center gap-3 bg-white/95 backdrop-blur-xs rounded-2xl px-4 py-3 shadow-[0_6px_24px_rgba(15,23,42,0.06)] border border-slate-200/70 absolute bottom-1 left-[14%] z-20 min-w-[176px]">
          <div
            className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0"
            style={{ backgroundColor: palette.accentSoft }}
          >
            <CalloutIcon iconKey={c2.iconKey} color={palette.accent} />
          </div>
          <div className="min-w-0">
            <div className="text-[11px] font-medium text-slate-500 truncate max-w-[135px]">{c2.label}</div>
            <div className="text-xl font-bold text-slate-900 tabular-nums leading-tight mt-0.5">
              {c2.formattedValue}
            </div>
          </div>
        </div>
      )}

      {c3 && (
        <div className="hidden md:flex items-center gap-3 bg-white/95 backdrop-blur-xs rounded-2xl px-4 py-3 shadow-[0_6px_24px_rgba(15,23,42,0.06)] border border-slate-200/70 absolute bottom-2 right-[6%] z-20 min-w-[186px]">
          <div
            className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0"
            style={{ backgroundColor: palette.accentSoft }}
          >
            <CalloutIcon iconKey={c3.iconKey} color={palette.accent} />
          </div>
          <div className="min-w-0">
            <div className="text-[11px] font-medium text-slate-500 truncate max-w-[140px]">{c3.label}</div>
            <div className="text-xl font-bold text-slate-900 tabular-nums leading-tight mt-0.5">
              {c3.formattedValue}
            </div>
          </div>
        </div>
      )}

      {/* Mobile / Small Screen Callout Grid Fallback */}
      <div className="grid grid-cols-2 gap-3 w-full mt-4 md:hidden">
        {callouts.map((c) => (
          <div
            key={c.id}
            className="flex items-center gap-2.5 bg-white rounded-xl p-3 border border-slate-200/80 shadow-xs"
          >
            <div
              className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0"
              style={{ backgroundColor: palette.accentSoft }}
            >
              <CalloutIcon iconKey={c.iconKey} color={palette.accent} />
            </div>
            <div className="min-w-0">
              <div className="text-[11px] font-medium text-slate-500 truncate">{c.label}</div>
              <div className="text-base font-bold text-slate-900 tabular-nums">{c.formattedValue}</div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};
