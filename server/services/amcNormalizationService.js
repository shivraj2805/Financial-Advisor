/**
 * Canonical AMC (Asset Management Company) Alias Mapping & Normalization Service.
 *
 * Maps legacy/variant AMC names (e.g. IDFC -> Bandhan, Jio BlackRock -> JioBlackRock)
 * to canonical AMC names while preserving historical/raw AMC identities and never
 * merging distinct schemes.
 */

const AMC_ALIAS_RULES = [
  {
    canonical: 'Bandhan Mutual Fund',
    aliases: ['Bandhan Mutual Fund', 'Bandhan AMC', 'IDFC Mutual Fund', 'IDFC Asset Management'],
    patterns: [/\bbandhan\b/i, /\bidfc\b/i]
  },
  {
    canonical: 'JioBlackRock Mutual Fund',
    aliases: [
      'JioBlackRock Mutual Fund',
      'Jio BlackRock Mutual Fund',
      'JioBlackRock Asset Management',
      'Jio BlackRock'
    ],
    patterns: [/jio\s*blackrock/i]
  },
  {
    canonical: 'HDFC Mutual Fund',
    aliases: ['HDFC Mutual Fund', 'HDFC Asset Management'],
    patterns: [/\bhdfc\b/i]
  },
  {
    canonical: 'SBI Mutual Fund',
    aliases: ['SBI Mutual Fund', 'SBI Funds Management'],
    patterns: [/\bsbi\b/i]
  },
  {
    canonical: 'ICICI Prudential Mutual Fund',
    aliases: ['ICICI Prudential Mutual Fund', 'ICICI Prudential Asset Management'],
    patterns: [/icici\s*prudential/i]
  },
  {
    canonical: 'Axis Mutual Fund',
    aliases: ['Axis Mutual Fund', 'Axis Asset Management'],
    patterns: [/\baxis\b/i]
  },
  {
    canonical: 'Nippon India Mutual Fund',
    aliases: [
      'Nippon India Mutual Fund',
      'Nippon Life India Asset Management',
      'Reliance Mutual Fund'
    ],
    patterns: [/\bnippon\b/i, /\breliance\s+mutual\b/i]
  },
  {
    canonical: 'Kotak Mahindra Mutual Fund',
    aliases: ['Kotak Mahindra Mutual Fund', 'Kotak Mutual Fund', 'Kotak Mahindra Asset Management'],
    patterns: [/\bkotak\b/i]
  },
  {
    canonical: 'UTI Mutual Fund',
    aliases: ['UTI Mutual Fund', 'UTI Asset Management'],
    patterns: [/\buti\b/i]
  },
  {
    canonical: 'PPFAS Mutual Fund',
    aliases: ['PPFAS Mutual Fund', 'Parag Parikh Mutual Fund', 'PPFAS Asset Management'],
    patterns: [/\bppfas\b/i, /parag\s*parikh/i]
  },
  {
    canonical: 'Mirae Asset Mutual Fund',
    aliases: ['Mirae Asset Mutual Fund', 'Mirae Asset Investment Managers'],
    patterns: [/mirae\s*asset/i]
  },
  {
    canonical: 'DSP Mutual Fund',
    aliases: ['DSP Mutual Fund', 'DSP BlackRock Mutual Fund', 'DSP Asset Managers'],
    patterns: [/\bdsp\b/i]
  },
  {
    canonical: 'Tata Mutual Fund',
    aliases: ['Tata Mutual Fund', 'Tata Asset Management'],
    patterns: [/\btata\b/i]
  },
  {
    canonical: 'Aditya Birla Sun Life Mutual Fund',
    aliases: [
      'Aditya Birla Sun Life Mutual Fund',
      'Birla Sun Life Mutual Fund',
      'Aditya Birla Sun Life AMC'
    ],
    patterns: [/aditya\s*birla|birla\s*sun\s*life/i]
  },
  {
    canonical: '360 ONE Mutual Fund',
    aliases: ['360 ONE Mutual Fund', 'IIFL Mutual Fund', '360 ONE Asset Management'],
    patterns: [/360\s*one/i, /\biifl\b/i]
  },
  {
    canonical: 'HSBC Mutual Fund',
    aliases: ['HSBC Mutual Fund', 'L&T Mutual Fund', 'HSBC Asset Management'],
    patterns: [/\bhsbc\b/i, /l\s*&\s*t\s+mutual/i]
  },
  {
    canonical: 'Franklin Templeton Mutual Fund',
    aliases: ['Franklin Templeton Mutual Fund', 'Franklin Templeton Asset Management'],
    patterns: [/franklin\s*templeton/i]
  },
  {
    canonical: 'Motilal Oswal Mutual Fund',
    aliases: ['Motilal Oswal Mutual Fund', 'Motilal Oswal Asset Management'],
    patterns: [/motilal\s*oswal/i]
  },
  {
    canonical: 'quant Mutual Fund',
    aliases: ['quant Mutual Fund', 'Quant Mutual Fund', 'Escorts Mutual Fund'],
    patterns: [/\bquant\b/i, /\bescorts\s+mutual\b/i]
  },
  {
    canonical: 'Canara Robeco Mutual Fund',
    aliases: ['Canara Robeco Mutual Fund', 'Canara Robeco Asset Management'],
    patterns: [/canara\s*robeco/i]
  },
  {
    canonical: 'Sundaram Mutual Fund',
    aliases: ['Sundaram Mutual Fund', 'Sundaram Asset Management'],
    patterns: [/\bsundaram\b/i]
  },
  {
    canonical: 'Edelweiss Mutual Fund',
    aliases: ['Edelweiss Mutual Fund', 'Edelweiss Asset Management'],
    patterns: [/\bedelweiss\b/i]
  },
  {
    canonical: 'Invesco Mutual Fund',
    aliases: ['Invesco Mutual Fund', 'Religare Invesco Mutual Fund'],
    patterns: [/\binvesco\b/i, /\breligare\b/i]
  },
  {
    canonical: 'WhiteOak Capital Mutual Fund',
    aliases: ['WhiteOak Capital Mutual Fund', 'YES Mutual Fund'],
    patterns: [/whiteoak/i]
  },
  {
    canonical: 'Zerodha Fund House',
    aliases: ['Zerodha Fund House', 'Zerodha Mutual Fund'],
    patterns: [/zerodha/i]
  },
  {
    canonical: 'Bajaj Finserv Mutual Fund',
    aliases: ['Bajaj Finserv Mutual Fund'],
    patterns: [/bajaj\s*finserv/i]
  },
  {
    canonical: 'Navi Mutual Fund',
    aliases: ['Navi Mutual Fund', 'Essel Mutual Fund'],
    patterns: [/\bnavi\s+mutual\b/i, /\bessel\s+mutual\b/i]
  }
];

function escapeRegex(str) {
  return String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Resolves a raw AMC / fundHouse (and optional schemeName fallback when fundHouse is null)
 * into a canonical AMC name without discarding raw fundHouse identity.
 */
function resolveCanonicalAmc(rawFundHouse, schemeName = '') {
  const cleanRaw = typeof rawFundHouse === 'string' ? rawFundHouse.trim() : '';
  const candidate = cleanRaw || (typeof schemeName === 'string' ? schemeName.trim() : '');

  if (!candidate) {
    return null;
  }

  for (const rule of AMC_ALIAS_RULES) {
    if (rule.patterns.some((rx) => rx.test(candidate))) {
      return rule.canonical;
    }
  }

  // Fallback for other registered AMCs not in explicit alias table: return cleaned raw fundHouse
  return cleanRaw || null;
}

/**
 * Returns all regex/text patterns matching a canonical AMC or alias query.
 */
function expandAmcSearchPatterns(queryOrCanonical) {
  const clean = typeof queryOrCanonical === 'string' ? queryOrCanonical.trim() : '';
  if (!clean) return [];

  for (const rule of AMC_ALIAS_RULES) {
    if (
      rule.canonical.toLowerCase() === clean.toLowerCase() ||
      rule.aliases.some((a) => a.toLowerCase() === clean.toLowerCase()) ||
      rule.patterns.some((rx) => rx.test(clean))
    ) {
      return rule.patterns;
    }
  }

  return [new RegExp(escapeRegex(clean), 'i')];
}

/**
 * Builds a MongoDB filter matching any scheme belonging to one or more AMCs (alias-aware).
 */
function buildAmcMongoFilter(amcsInput) {
  const list = Array.isArray(amcsInput)
    ? amcsInput
    : typeof amcsInput === 'string'
      ? amcsInput.split(',').map((s) => s.trim()).filter(Boolean)
      : [];

  if (list.length === 0) return null;

  const orClauses = [];
  for (const amc of list) {
    const patterns = expandAmcSearchPatterns(amc);
    for (const rx of patterns) {
      orClauses.push({ canonicalFundHouse: rx });
      orClauses.push({ fundHouse: rx });
      orClauses.push({ schemeName: rx });
    }
  }

  return orClauses.length > 0 ? { $or: orClauses } : null;
}

module.exports = {
  AMC_ALIAS_RULES,
  resolveCanonicalAmc,
  expandAmcSearchPatterns,
  buildAmcMongoFilter
};
