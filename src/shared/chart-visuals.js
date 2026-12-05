// Pure Chart Visuals module: schema, clamping, color alpha conversion, and Vest TradingView mark transforms.
// Zero top-level DOM or chrome.* access (100% unit-testable in Node).

export const CHART_MARKER_STYLES = Object.freeze([
  'arrow_price',
  'arrow_only',
  'chevron_price',
  'pointer_arrow',
  'hollow_triangle',
  'diamond_price',
  'mini_dot',
  'default_bs',
  'hidden',
]);

export const CHART_STYLE_GLYPHS = Object.freeze({
  chevron_price: Object.freeze({ buy: '⌃', sell: '⌄' }),
  pointer_arrow: Object.freeze({ buy: '↑', sell: '↓' }),
  hollow_triangle: Object.freeze({ buy: '△', sell: '▽' }),
  diamond_price: Object.freeze({ buy: '◆', sell: '◆' }),
});

export const CHART_COLOR_PRESETS = Object.freeze({
  classic: Object.freeze({ buyColor: '#22c55e', sellColor: '#f43f5e' }),
  high_contrast: Object.freeze({ buyColor: '#06b6d4', sellColor: '#f97316' }),
  electric: Object.freeze({ buyColor: '#3b82f6', sellColor: '#ec4899' }),
  gold_violet: Object.freeze({ buyColor: '#eab308', sellColor: '#a855f7' }),
});

export const CHART_POSITION_PLACEMENTS = Object.freeze(['default', 'left']);

export const DEFAULT_CHART_VISUALS = Object.freeze({
  markerStyle: 'arrow_price',
  markerSize: 10,
  showExecPrice: true,
  execPriceFontSize: 10,
  execPriceBold: true,
  markerOpacity: 0.85,
  buyColor: '#22c55e',
  sellColor: '#f43f5e',
  positionOpacity: 0.45,
  lineOpacity: 0.55,
  positionPlacement: 'left',
});

export const CHART_VISUALS_BOUNDS = Object.freeze({
  markerSize: Object.freeze({ min: 6, max: 24 }),
  execPriceFontSize: Object.freeze({ min: 9, max: 22 }),
  markerOpacity: Object.freeze({ min: 0.25, max: 1.0 }),
  positionOpacity: Object.freeze({ min: 0.2, max: 1.0 }),
  lineOpacity: Object.freeze({ min: 0.15, max: 1.0 }),
});

function clampNumber(val, min, max, fallback) {
  const n = typeof val === 'number' ? val : typeof val === 'string' && val.trim() !== '' ? Number(val) : NaN;
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

function formatAlpha(alpha) {
  const clamped = Math.min(1, Math.max(0, Number.isFinite(alpha) ? alpha : 1));
  return String(Number(clamped.toFixed(4)));
}

function normalizeHexColor(val, fallback) {
  if (typeof val !== 'string') return fallback;
  const s = val.trim();
  const shortMatch = s.match(/^#([0-9a-fA-F]{3})$/);
  if (shortMatch) {
    const [r, g, b] = shortMatch[1].toLowerCase().split('');
    return `#${r}${r}${g}${g}${b}${b}`;
  }
  const fullMatch = s.match(/^#([0-9a-fA-F]{6})$/);
  if (fullMatch) {
    return `#${fullMatch[1].toLowerCase()}`;
  }
  return fallback;
}

/**
 * Normalize and clamp Chart Visuals configuration safely.
 */
export function normalizeChartVisuals(raw) {
  const r = raw && typeof raw === 'object' ? raw : {};
  const d = DEFAULT_CHART_VISUALS;
  const b = CHART_VISUALS_BOUNDS;

  const markerStyle = CHART_MARKER_STYLES.includes(r.markerStyle) ? r.markerStyle : d.markerStyle;
  const markerSize = Math.round(
    clampNumber(r.markerSize, b.markerSize.min, b.markerSize.max, d.markerSize),
  );
  const showExecPrice = typeof r.showExecPrice === 'boolean' ? r.showExecPrice : d.showExecPrice;
  const execPriceFontSize = Math.round(
    clampNumber(r.execPriceFontSize, b.execPriceFontSize.min, b.execPriceFontSize.max, d.execPriceFontSize),
  );
  const execPriceBold = typeof r.execPriceBold === 'boolean' ? r.execPriceBold : d.execPriceBold;
  const markerOpacity = Number(
    clampNumber(r.markerOpacity, b.markerOpacity.min, b.markerOpacity.max, d.markerOpacity).toFixed(4),
  );
  const positionOpacity = Number(
    clampNumber(r.positionOpacity, b.positionOpacity.min, b.positionOpacity.max, d.positionOpacity).toFixed(4),
  );
  const lineOpacity = Number(
    clampNumber(r.lineOpacity, b.lineOpacity.min, b.lineOpacity.max, d.lineOpacity).toFixed(4),
  );
  const buyColor = normalizeHexColor(r.buyColor, d.buyColor);
  const sellColor = normalizeHexColor(r.sellColor, d.sellColor);
  const positionPlacement = CHART_POSITION_PLACEMENTS.includes(r.positionPlacement)
    ? r.positionPlacement
    : d.positionPlacement;

  return {
    markerStyle,
    markerSize,
    showExecPrice,
    execPriceFontSize,
    execPriceBold,
    markerOpacity,
    buyColor,
    sellColor,
    positionOpacity,
    lineOpacity,
    positionPlacement,
  };
}

/**
 * Convert `#RGB`, `#RGBA`, `#RRGGBB`, `#RRGGBBAA`, `rgb(...)`, `rgba(...)`, or `oklch(...)`
 * into a valid CSS color with the requested alpha (clamped to 0..1).
 */
export function applyAlphaToColor(color, alpha = 1) {
  if (typeof color !== 'string') return '';
  const trimmed = color.trim();
  if (!trimmed) return '';

  const aNum = typeof alpha === 'number' && Number.isFinite(alpha) ? Math.min(1, Math.max(0, alpha)) : 1;
  const aStr = formatAlpha(aNum);

  // #RGB or #RGBA
  const hexShort = trimmed.match(/^#([0-9a-fA-F]{3})([0-9a-fA-F])?$/);
  if (hexShort) {
    const [r, g, b] = hexShort[1].split('').map((c) => parseInt(c + c, 16));
    return `rgba(${r}, ${g}, ${b}, ${aStr})`;
  }

  // #RRGGBB or #RRGGBBAA
  const hexLong = trimmed.match(/^#([0-9a-fA-F]{2})([0-9a-fA-F]{2})([0-9a-fA-F]{2})([0-9a-fA-F]{2})?$/);
  if (hexLong) {
    const r = parseInt(hexLong[1], 16);
    const g = parseInt(hexLong[2], 16);
    const b = parseInt(hexLong[3], 16);
    return `rgba(${r}, ${g}, ${b}, ${aStr})`;
  }

  // rgb(r, g, b) / rgba(r, g, b, a) / rgb(r g b / a)
  const rgbMatch = trimmed.match(
    /^rgba?\(\s*([0-9]+(?:\.[0-9]+)?%?)\s*[,\s]\s*([0-9]+(?:\.[0-9]+)?%?)\s*[,\s]\s*([0-9]+(?:\.[0-9]+)?%?)(?:\s*[,/]\s*[^)]+)?\s*\)$/i,
  );
  if (rgbMatch) {
    const parseChannel = (tok) => {
      if (tok.endsWith('%')) {
        const pct = parseFloat(tok.slice(0, -1));
        return Math.round(Math.min(255, Math.max(0, (pct / 100) * 255)));
      }
      return Math.round(Math.min(255, Math.max(0, parseFloat(tok))));
    };
    const r = parseChannel(rgbMatch[1]);
    const g = parseChannel(rgbMatch[2]);
    const b = parseChannel(rgbMatch[3]);
    return `rgba(${r}, ${g}, ${b}, ${aStr})`;
  }

  // oklch(L C H) or oklch(L C H / A)
  const oklchMatch = trimmed.match(/^oklch\(\s*([^/)]+?)(?:\s*\/\s*[^)]+)?\s*\)$/i);
  if (oklchMatch) {
    const channels = oklchMatch[1].trim().replace(/\s+/g, ' ');
    if (channels) {
      return `oklch(${channels} / ${aStr})`;
    }
  }

  // Unknown CSS keyword (e.g. 'transparent', 'inherit') -> return unchanged safely
  return trimmed;
}

/**
 * Normalize a TradingView timestamp into UNIX seconds (converts millisecond timestamps > 1e12).
 */
export function normalizeTvTimeSeconds(ts) {
  const n = typeof ts === 'number' ? ts : Number(ts);
  if (!Number.isFinite(n) || n <= 0) return 0;
  return n > 1e12 ? Math.floor(n / 1000) : Math.floor(n);
}

/**
 * Format an execution price cleanly with thousands separators and no trailing decimal zeros.
 * Example: 96420.5 -> '96,420.5', 96580 -> '96,580', 0.0045 -> '0.0045'.
 */
export function formatExecutionPrice(price) {
  if (typeof price !== 'number' || !Number.isFinite(price) || price <= 0) return '';
  const decimals = price >= 1000 ? 4 : price >= 1 ? 5 : 8;
  const fixed = price.toFixed(decimals).replace(/(?:\.0+|(\.\d*?[1-9])0+)$/, '$1');
  const [intPart, fracPart] = fixed.split('.');
  const grouped = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return fracPart !== undefined ? `${grouped}.${fracPart}` : grouped;
}

/**
 * Extract structured execution mark metadata from Vest's TradingView `getMarks` object.
 * Handles comma-formatted prices and decimals cleanly (e.g. "Bought 0.5 BTC at $96,420.50").
 */
export function parseVestMark(mark) {
  if (!mark || typeof mark !== 'object') return null;

  const id = mark.id !== undefined && mark.id !== null ? String(mark.id) : '';
  const time = normalizeTvTimeSeconds(mark.time);

  const label = typeof mark.label === 'string' ? mark.label.trim() : '';
  const textStr = Array.isArray(mark.text)
    ? mark.text.filter((x) => typeof x === 'string').join(' ')
    : typeof mark.text === 'string'
      ? mark.text
      : '';

  // Determine buy/sell side from label first, then mark.side, then text
  let side = null;
  if (/^B(?:UY)?$/i.test(label) || /^L(?:ONG)?$/i.test(label)) {
    side = 'buy';
  } else if (/^S(?:ELL|HORT)?$/i.test(label)) {
    side = 'sell';
  } else if (typeof mark.side === 'string') {
    const s = mark.side.trim().toLowerCase();
    if (s === 'buy' || s === 'long') side = 'buy';
    else if (s === 'sell' || s === 'short') side = 'sell';
  }
  if (!side && textStr) {
    if (/\b(?:bought|buy|long)\b/i.test(textStr)) side = 'buy';
    else if (/\b(?:sold|sell|short)\b/i.test(textStr)) side = 'sell';
  }
  if (!side) side = 'buy';

  // Extract price: direct numeric field first, then text patterns
  let price = null;
  if (typeof mark.price === 'number' && Number.isFinite(mark.price) && mark.price > 0) {
    price = mark.price;
  } else if (typeof mark.price === 'string' && mark.price.trim()) {
    const n = Number(mark.price.replace(/[$,\s]/g, ''));
    if (Number.isFinite(n) && n > 0) price = n;
  }

  if (price === null && textStr) {
    const numPattern = '([0-9]{1,3}(?:,[0-9]{3})+(?:\\.[0-9]+)?|[0-9]+(?:\\.[0-9]+)?)';
    const patterns = [
      new RegExp(`(?:\\bat\\b|@)\\s*\\$?\\s*${numPattern}`, 'i'),
      new RegExp(`\\$\\s*${numPattern}`),
      new RegExp(`(?:\\bprice\\b|\\bpx\\b)\\s*[:=]?\\s*\\$?\\s*${numPattern}`, 'i'),
    ];
    for (const re of patterns) {
      const m = textStr.match(re);
      if (m && m[1]) {
        const parsed = Number(m[1].replace(/,/g, ''));
        if (Number.isFinite(parsed) && parsed > 0) {
          price = parsed;
          break;
        }
      }
    }
  }

  const formattedPrice = price !== null ? formatExecutionPrice(price) : '';

  return {
    id,
    time,
    side,
    price,
    formattedPrice,
  };
}

/**
 * Transform Vest's raw `getMarks` array according to the active Chart Visuals config.
 * - 'hidden'       -> []
 * - 'default_bs'   -> original marks untouched
 * - 'mini_dot'     -> compact dot marks (label: '', minSize: 10, alpha-adjusted buy/sell colors)
 * - 'arrow_price' / 'arrow_only' -> { passThroughMarks: [], executions: [...], fallbackMarks: [...] }
 */
export function transformVestMarks(marks, cfg) {
  const list = Array.isArray(marks) ? marks : [];
  const norm = normalizeChartVisuals(cfg);

  if (norm.markerStyle === 'hidden') {
    return [];
  }

  if (norm.markerStyle === 'default_bs') {
    return list;
  }

  if (norm.markerStyle === 'mini_dot') {
    const dotSize = Math.max(8, norm.markerSize);
    return list.map((mark) => {
      const parsed = parseVestMark(mark);
      if (!parsed) return mark;
      const baseColor = parsed.side === 'buy' ? norm.buyColor : norm.sellColor;
      const rgba = applyAlphaToColor(baseColor, norm.markerOpacity);
      return {
        ...mark,
        label: '',
        minSize: dotSize,
        labelFontColor: rgba,
        color: {
          border: rgba,
          background: rgba,
        },
      };
    });
  }

  // 'arrow_price' | 'arrow_only' | 'chevron_price' | 'pointer_arrow' | 'hollow_triangle' | 'diamond_price'
  const executions = [];
  const fallbackMarks = [];
  const textAlpha = Math.min(1, Number((norm.markerOpacity + 0.1).toFixed(4)));
  const bgAlpha = Math.max(0.15, Number((norm.markerOpacity * 0.25).toFixed(4)));
  const weight = norm.execPriceBold ? '600 ' : '';
  const font = `${weight}${norm.execPriceFontSize}px -apple-system, BlinkMacSystemFont, monospace`;
  const styleGlyph = CHART_STYLE_GLYPHS[norm.markerStyle] || null;
  const arrowHeight = norm.markerSize;
  const arrowSpacing = Math.max(2, Math.round(norm.markerSize * 0.25));
  const hasExplicitSize = cfg && typeof cfg === 'object' && cfg.markerSize !== undefined;
  const fallbackMinSize = styleGlyph || hasExplicitSize ? Math.max(10, norm.markerSize + 4) : 16;

  for (const mark of list) {
    const parsed = parseVestMark(mark);
    if (!parsed) continue;
    const baseColor = parsed.side === 'buy' ? norm.buyColor : norm.sellColor;
    const arrowColor = applyAlphaToColor(baseColor, norm.markerOpacity);
    const textColor = applyAlphaToColor(baseColor, textAlpha);
    const glyphChar = styleGlyph ? (parsed.side === 'buy' ? styleGlyph.buy : styleGlyph.sell) : '';
    let execText = '';
    if (norm.markerStyle === 'arrow_price') {
      execText = norm.showExecPrice && parsed.formattedPrice ? parsed.formattedPrice : '';
    } else if (styleGlyph) {
      execText = norm.showExecPrice && parsed.formattedPrice ? `${glyphChar} ${parsed.formattedPrice}` : glyphChar;
    }
    const tooltip = Array.isArray(mark.text)
      ? mark.text.filter((x) => typeof x === 'string').join(' ')
      : typeof mark.text === 'string'
        ? mark.text
        : '';

    executions.push({
      id: parsed.id,
      time: normalizeTvTimeSeconds(parsed.time),
      side: parsed.side,
      price: parsed.price,
      formattedPrice: parsed.formattedPrice,
      text: execText,
      arrowColor,
      textColor,
      font,
      arrowHeight,
      arrowSpacing,
      tooltip,
    });

    fallbackMarks.push({
      ...mark,
      label: styleGlyph ? glyphChar : (parsed.side === 'buy' ? '▲' : '▼'),
      minSize: fallbackMinSize,
      labelFontColor: textColor,
      color: {
        border: arrowColor,
        background: applyAlphaToColor(baseColor, bgAlpha),
      },
    });
  }

  return {
    passThroughMarks: [],
    executions,
    fallbackMarks,
  };
}
