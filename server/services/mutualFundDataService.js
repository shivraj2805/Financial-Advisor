const axios = require('axios');

const DEFAULT_BASE_URL = process.env.MF_NAV_PROVIDER_BASE_URL || 'https://mfnav.in';
const DEFAULT_AMFI_URL =
  process.env.AMFI_NAV_URL || 'https://www.amfiindia.com/spages/NAVAll.txt';
const DEFAULT_TIMEOUT_MS = Number(process.env.MF_API_TIMEOUT_MS) || 15000;
const DEFAULT_MAX_RETRIES = 3;
const DEFAULT_RATE_LIMIT_PER_MIN = Number(process.env.MF_RATE_LIMIT_PER_MIN) || 90;

const MONTHS_MAP = {
  jan: '01',
  feb: '02',
  mar: '03',
  apr: '04',
  may: '05',
  jun: '06',
  jul: '07',
  aug: '08',
  sep: '09',
  oct: '10',
  nov: '11',
  dec: '12'
};

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isRetryableError(err) {
  const status = err.response?.status;
  if (!status) return true; // network, timeout, ECONNRESET, ECONNABORTED
  return status === 429 || status === 502 || status === 503 || status === 504;
}

function firstFiniteNumber(...candidates) {
  for (const val of candidates) {
    if (val === null || val === undefined || val === '') continue;
    const num = Number(val);
    if (Number.isFinite(num)) return num;
  }
  return null;
}

function parseIsoDateString(value) {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  if (!match) return null;
  const date = new Date(`${trimmed}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime())) return null;
  if (date.toISOString().slice(0, 10) !== trimmed) return null;
  return trimmed;
}

function parseAmfiDateToIso(value) {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  const match = /^(\d{1,2})-([A-Za-z]{3})-(\d{4})$/.exec(trimmed);
  if (!match) return parseIsoDateString(trimmed);
  const day = match[1].padStart(2, '0');
  const month = MONTHS_MAP[match[2].toLowerCase()];
  if (!month) return null;
  return parseIsoDateString(`${match[3]}-${month}-${day}`);
}

function parseValidNav(value) {
  if (value === null || value === undefined || value === '' || typeof value === 'boolean') {
    return null;
  }
  const cleaned = typeof value === 'string' ? value.replace(/,/g, '').trim() : value;
  if (cleaned === '') return null;
  const num = Number(cleaned);
  if (!Number.isFinite(num) || num <= 0) return null;
  return Number(num.toFixed(6));
}

function parseOptionalNumber(value) {
  if (value === null || value === undefined || value === '' || typeof value === 'boolean') {
    return null;
  }
  const num = Number(value);
  return Number.isFinite(num) ? Number(num.toFixed(4)) : null;
}

function normalizeSchemeCode(code) {
  if (code === null || code === undefined) return null;
  const str = String(code).trim();
  if (!/^\d{3,10}$/.test(str)) return null;
  return str;
}

function extractVerifiedPlanAndOption({ planType, optionType, schemeName }) {
  let verifiedPlan = null;
  if (typeof planType === 'string') {
    const p = planType.trim().toLowerCase();
    if (p === 'direct' || p === 'direct plan') verifiedPlan = 'Direct';
    else if (p === 'regular' || p === 'regular plan') verifiedPlan = 'Regular';
  }
  if (!verifiedPlan && typeof schemeName === 'string') {
    if (/\bdirect\s+plan\b|\(\s*direct\s*\)|-\s*direct\b/i.test(schemeName)) {
      verifiedPlan = 'Direct';
    } else if (/\bregular\s+plan\b|\(\s*regular\s*\)|-\s*regular\b/i.test(schemeName)) {
      verifiedPlan = 'Regular';
    }
  }

  let verifiedOption = null;
  if (typeof optionType === 'string') {
    const o = optionType.trim().toLowerCase();
    if (o === 'growth' || o === 'growth option') verifiedOption = 'Growth';
    else if (o.includes('idcw') || o.includes('dividend')) verifiedOption = 'IDCW';
    else if (o.includes('bonus')) verifiedOption = 'Bonus';
  }
  if (!verifiedOption && typeof schemeName === 'string') {
    if (/\bgrowth\b/i.test(schemeName)) verifiedOption = 'Growth';
    else if (/\bidcw\b|\bdividend\b/i.test(schemeName)) verifiedOption = 'IDCW';
    else if (/\bbonus\b/i.test(schemeName)) verifiedOption = 'Bonus';
  }

  return { planType: verifiedPlan, optionType: verifiedOption };
}

function normalizeNullableString(value) {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed || trimmed === '-' || trimmed.toUpperCase() === 'N.A.') return null;
  return trimmed;
}

function validateAndNormalizeNavRow(row, fallbackDate = null) {
  if (!row || typeof row !== 'object') {
    return { valid: false, reason: 'Row is not an object' };
  }

  const schemeCode = normalizeSchemeCode(row.scheme_code ?? row.schemeCode);
  if (!schemeCode) {
    return { valid: false, reason: 'Invalid or missing scheme_code' };
  }

  const schemeName = normalizeNullableString(row.scheme_name ?? row.schemeName);
  if (!schemeName) {
    return { valid: false, reason: 'Missing scheme_name' };
  }

  const nav = parseValidNav(row.nav);
  if (nav === null) {
    return { valid: false, reason: 'Invalid or non-positive NAV value' };
  }

  const navDate = parseIsoDateString(row.date ?? row.nav_date ?? fallbackDate);
  if (!navDate) {
    return { valid: false, reason: 'Invalid or missing nav_date' };
  }

  const { planType, optionType } = extractVerifiedPlanAndOption({
    planType: row.plan_type ?? row.planType,
    optionType: row.option_type ?? row.optionType,
    schemeName
  });

  return {
    valid: true,
    record: {
      schemeCode,
      schemeName,
      fundHouse: normalizeNullableString(row.fund_house ?? row.fundHouse),
      isin: normalizeNullableString(row.isin),
      isinReinvest: normalizeNullableString(row.isin_reinvest ?? row.isinReinvest),
      category: normalizeNullableString(row.category),
      subCategory: normalizeNullableString(row.sub_category ?? row.subCategory),
      planType,
      optionType,
      nav,
      navDate,
      dayChangePercentage: parseOptionalNumber(
        row.day_change_pct ?? row.dayChangePercentage
      )
    }
  };
}

/**
 * Parses AMFI section header like:
 *   "Open Ended Schemes(Equity Scheme - Flexi Cap Fund)"
 * into clean { category, subCategory } without inventing missing fields.
 */
function parseAmfiSectionHeader(line) {
  const catMatch = /\(([^)]+)\)/.exec(line);
  if (!catMatch) return { category: null, subCategory: null };
  const inner = catMatch[1].trim();
  const dashIdx = inner.indexOf(' - ');
  if (dashIdx !== -1) {
    const rawCat = inner.slice(0, dashIdx).replace(/\s+scheme$/i, '').trim();
    const rawSubCat = inner.slice(dashIdx + 3).trim();
    return {
      category: rawCat || inner,
      subCategory: rawSubCat || null
    };
  }
  return {
    category: inner.replace(/\s+scheme$/i, '').trim() || inner,
    subCategory: null
  };
}

/**
 * Parses official AMFI semicolon-delimited NAVAll.txt content for verification & fallback.
 */
function parseAmfiNavText(rawText) {
  if (typeof rawText !== 'string' || !rawText.trim()) {
    return { records: [], invalidCount: 0, totalDataLines: 0, skippedSamples: [] };
  }

  const lines = rawText.split(/\r?\n/);
  const records = [];
  const skippedSamples = [];
  let invalidCount = 0;
  let totalDataLines = 0;
  let currentFundHouse = null;
  let currentCategory = null;
  let currentSubCategory = null;

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;

    if (!line.includes(';')) {
      if (/^(open ended|close ended|interval fund)/i.test(line)) {
        const parsedHeader = parseAmfiSectionHeader(line);
        if (parsedHeader.category) currentCategory = parsedHeader.category;
        currentSubCategory = parsedHeader.subCategory;
      } else {
        currentFundHouse = line;
      }
      continue;
    }

    const parts = line.split(';').map((p) => p.trim());
    if (parts[0].toLowerCase() === 'scheme code') continue;

    totalDataLines += 1;

    let schemeCodeRaw;
    let isinRaw;
    let isinReinvestRaw;
    let schemeNameRaw;
    let navRaw;
    let dateRaw;
    let planRaw = null;
    let optionRaw = null;

    if (parts.length >= 8) {
      [schemeCodeRaw, isinRaw, isinReinvestRaw, schemeNameRaw, planRaw, optionRaw, navRaw, dateRaw] =
        parts;
    } else if (parts.length >= 6) {
      [schemeCodeRaw, isinRaw, isinReinvestRaw, schemeNameRaw, navRaw, dateRaw] = parts;
    } else {
      invalidCount += 1;
      if (skippedSamples.length < 10) {
        skippedSamples.push({ line: line.slice(0, 120), reason: 'Insufficient semicolon columns' });
      }
      continue;
    }

    const isoDate = parseAmfiDateToIso(dateRaw);
    const normalized = validateAndNormalizeNavRow(
      {
        scheme_code: schemeCodeRaw,
        scheme_name: schemeNameRaw,
        fund_house: currentFundHouse,
        category: currentCategory,
        sub_category: currentSubCategory,
        isin: isinRaw,
        isin_reinvest: isinReinvestRaw,
        plan_type: planRaw,
        option_type: optionRaw,
        nav: navRaw,
        date: isoDate
      },
      isoDate
    );

    if (normalized.valid) {
      records.push(normalized.record);
    } else {
      invalidCount += 1;
      if (skippedSamples.length < 10) {
        skippedSamples.push({ schemeCode: schemeCodeRaw, reason: normalized.reason });
      }
    }
  }

  return { records, invalidCount, totalDataLines, skippedSamples };
}

function extractPaginatedEnvelope(data, requestedPage, requestedPageSize) {
  const rows = Array.isArray(data)
    ? data
    : Array.isArray(data?.results)
      ? data.results
      : Array.isArray(data?.data)
        ? data.data
        : Array.isArray(data?.items)
          ? data.items
          : Array.isArray(data?.records)
            ? data.records
            : null;

  if (!rows) {
    const err = new Error('Provider returned invalid paginated NAV response structure');
    err.statusCode = 502;
    throw err;
  }

  const paginationObj = data?.pagination && typeof data.pagination === 'object'
    ? data.pagination
    : {};

  const total = firstFiniteNumber(
    data?.total,
    data?.total_count,
    data?.total_records,
    data?.count,
    paginationObj.total,
    paginationObj.total_count,
    paginationObj.count
  );

  const currentPage =
    firstFiniteNumber(data?.page, data?.current_page, paginationObj.page) ?? requestedPage;

  const effectivePageSize =
    firstFiniteNumber(
      data?.page_size,
      data?.pageSize,
      data?.limit,
      paginationObj.page_size,
      paginationObj.limit
    ) ?? requestedPageSize;

  const explicitTotalPages = firstFiniteNumber(
    data?.total_pages,
    data?.totalPages,
    data?.pages,
    paginationObj.total_pages,
    paginationObj.totalPages
  );

  const computedTotalPages =
    explicitTotalPages !== null
      ? explicitTotalPages
      : total !== null && effectivePageSize > 0
        ? Math.ceil(total / effectivePageSize)
        : null;

  const nextCursor =
    data?.next_cursor ?? data?.nextCursor ?? paginationObj.next_cursor ?? null;

  const nextPage = firstFiniteNumber(
    data?.next_page,
    data?.nextPage,
    paginationObj.next_page
  );

  const nextUrl = typeof data?.next === 'string' && data.next.trim() ? data.next.trim() : null;

  const explicitHasNext =
    typeof data?.has_next === 'boolean'
      ? data.has_next
      : typeof data?.hasNext === 'boolean'
        ? data.hasNext
        : typeof data?.has_more === 'boolean'
          ? data.has_more
          : typeof paginationObj.has_next === 'boolean'
            ? paginationObj.has_next
            : null;

  let hasNext = false;
  if (rows.length === 0) {
    hasNext = false;
  } else if (explicitHasNext !== null) {
    hasNext = explicitHasNext;
  } else if (nextCursor) {
    hasNext = true;
  } else if (nextUrl) {
    hasNext = true;
  } else if (nextPage !== null && nextPage > currentPage) {
    hasNext = true;
  } else if (computedTotalPages !== null) {
    hasNext = currentPage < computedTotalPages;
  } else if (rows.length >= effectivePageSize) {
    // Unknown total_pages/total, but page is full -> probe next page safely
    hasNext = true;
  }

  return {
    rows,
    total,
    currentPage,
    effectivePageSize,
    totalPages: computedTotalPages,
    nextCursor,
    nextPage,
    nextUrl,
    hasNext
  };
}

/**
 * Factory creating a rate-limited, retry-capable mutual fund data provider client.
 */
function createMutualFundDataService({
  baseUrl = DEFAULT_BASE_URL,
  amfiUrl = DEFAULT_AMFI_URL,
  timeoutMs = DEFAULT_TIMEOUT_MS,
  maxRetries = DEFAULT_MAX_RETRIES,
  rateLimitPerMin = DEFAULT_RATE_LIMIT_PER_MIN,
  httpClient = axios.create({ timeout: timeoutMs })
} = {}) {
  const requestTimestamps = [];

  async function enforceRateLimit() {
    if (!rateLimitPerMin || rateLimitPerMin <= 0) return;
    const now = Date.now();
    const windowStart = now - 60000;
    while (requestTimestamps.length > 0 && requestTimestamps[0] < windowStart) {
      requestTimestamps.shift();
    }
    if (requestTimestamps.length >= rateLimitPerMin) {
      const waitMs = Math.max(50, requestTimestamps[0] + 60000 - now + 20);
      await sleep(waitMs);
    }
    requestTimestamps.push(Date.now());
  }

  async function requestWithRetry(url, config = {}) {
    let lastError;
    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      try {
        await enforceRateLimit();
        const response = await httpClient.get(url, {
          timeout: timeoutMs,
          ...config
        });
        return response.data;
      } catch (err) {
        lastError = err;
        if (!isRetryableError(err) || attempt === maxRetries) {
          break;
        }
        const retryAfterSec = Number(err.response?.headers?.['retry-after']);
        const delayMs =
          Number.isFinite(retryAfterSec) && retryAfterSec > 0
            ? retryAfterSec * 1000
            : 500 * Math.pow(2, attempt);
        await sleep(delayMs);
      }
    }

    const status = lastError?.response?.status;
    const out = new Error(
      lastError?.code === 'ECONNABORTED'
        ? `Mutual fund provider request timed out after ${timeoutMs}ms`
        : status
          ? `Mutual fund provider returned HTTP ${status}: ${lastError.message}`
          : `Mutual fund provider unavailable: ${lastError?.message || 'Network error'}`
    );
    out.statusCode = status === 404 ? 404 : status === 429 ? 429 : 502;
    out.cause = lastError;
    throw out;
  }

  async function getLatestNavDate() {
    const data = await requestWithRetry(`${baseUrl}/api/date/latest`);
    const rawDate =
      typeof data === 'string'
        ? data
        : data?.latest_nav_date ?? data?.nav_date ?? data?.date;

    const latestNavDate = parseIsoDateString(rawDate);
    if (!latestNavDate) {
      const err = new Error('Provider returned invalid latest NAV date format');
      err.statusCode = 502;
      throw err;
    }

    return {
      latestNavDate,
      source: 'mfnav.in'
    };
  }

  async function fetchNavsByDate(
    navDate,
    { page = 1, pageSize = 2500, cursor = null, directUrl = null } = {}
  ) {
    const validDate = parseIsoDateString(navDate);
    if (!validDate) {
      const err = new Error('navDate must be in YYYY-MM-DD format');
      err.statusCode = 400;
      throw err;
    }

    let requestUrl = `${baseUrl}/api/date/${validDate}`;
    let config = { params: { page, page_size: pageSize } };

    if (directUrl) {
      requestUrl = directUrl.startsWith('http') ? directUrl : `${baseUrl}${directUrl}`;
      config = {};
    } else if (cursor) {
      config = { params: { cursor, page_size: pageSize } };
    }

    const data = await requestWithRetry(requestUrl, config);
    const envelope = extractPaginatedEnvelope(data, page, pageSize);

    const validRecords = [];
    const invalidRecords = [];

    for (const row of envelope.rows) {
      const result = validateAndNormalizeNavRow(row, validDate);
      if (result.valid) {
        validRecords.push(result.record);
      } else {
        invalidRecords.push({ row, reason: result.reason });
      }
    }

    return {
      navDate: validDate,
      page: envelope.currentPage,
      pageSize: envelope.effectivePageSize,
      total: envelope.total,
      totalPages: envelope.totalPages,
      nextCursor: envelope.nextCursor,
      nextPage: envelope.nextPage,
      nextUrl: envelope.nextUrl,
      hasNext: envelope.hasNext,
      rawCount: envelope.rows.length,
      validRecords,
      invalidRecords
    };
  }

  /**
   * Fetches all pages for a given NAV date, handling page-based, cursor-based,
   * repeated-page loops, empty final pages, and incomplete-pagination checks.
   */
  async function fetchAllNavsForDate(
    navDate,
    { pageSize = 2500, maxPages = 100 } = {}
  ) {
    let page = 1;
    let cursor = null;
    let directUrl = null;
    let expectedTotal = null;
    let reportedTotalPages = null;
    let pagesFetched = 0;
    let repeatedPageDetected = false;
    let emptyFinalPage = false;

    const allValidRecords = [];
    const allInvalidRecords = [];
    const seenSchemeCodes = new Set();
    const seenCursors = new Set();

    while (pagesFetched < maxPages) {
      const pageResult = await fetchNavsByDate(navDate, {
        page,
        pageSize,
        cursor,
        directUrl
      });

      if (pageResult.rawCount === 0) {
        emptyFinalPage = true;
        break;
      }

      pagesFetched += 1;

      if (expectedTotal === null && pageResult.total !== null) {
        expectedTotal = pageResult.total;
      }
      if (reportedTotalPages === null && pageResult.totalPages !== null) {
        reportedTotalPages = pageResult.totalPages;
      }

      // Detect repeated page responses (e.g., provider ignoring ?page=2 or repeating cursor)
      let newCodesOnThisPage = 0;
      for (const rec of pageResult.validRecords) {
        if (!seenSchemeCodes.has(rec.schemeCode)) {
          newCodesOnThisPage += 1;
        }
      }

      if (pagesFetched > 1 && pageResult.validRecords.length > 0 && newCodesOnThisPage === 0) {
        repeatedPageDetected = true;
        break;
      }

      for (const rec of pageResult.validRecords) {
        seenSchemeCodes.add(rec.schemeCode);
      }

      allValidRecords.push(...pageResult.validRecords);
      allInvalidRecords.push(...pageResult.invalidRecords);

      if (!pageResult.hasNext) {
        break;
      }

      // Determine next navigation step without looping
      if (pageResult.nextCursor) {
        if (seenCursors.has(pageResult.nextCursor)) {
          repeatedPageDetected = true;
          break;
        }
        seenCursors.add(pageResult.nextCursor);
        cursor = pageResult.nextCursor;
        directUrl = null;
        page += 1;
      } else if (pageResult.nextUrl) {
        if (seenCursors.has(pageResult.nextUrl)) {
          repeatedPageDetected = true;
          break;
        }
        seenCursors.add(pageResult.nextUrl);
        directUrl = pageResult.nextUrl;
        cursor = null;
        page += 1;
      } else {
        const nextPageNum = pageResult.nextPage ?? page + 1;
        if (nextPageNum <= page) {
          repeatedPageDetected = true;
          break;
        }
        page = nextPageNum;
        cursor = null;
        directUrl = null;
      }
    }

    const totalReceived = allValidRecords.length + allInvalidRecords.length;
    const hitPageCap = pagesFetched >= maxPages;
    const missingExpectedRecords =
      expectedTotal !== null && expectedTotal > 0 && seenSchemeCodes.size < expectedTotal && totalReceived < expectedTotal;

    const incompletePagination =
      repeatedPageDetected || hitPageCap || missingExpectedRecords;

    return {
      navDate,
      pagesFetched,
      expectedTotal,
      totalRecordsAvailable: expectedTotal ?? totalReceived,
      reportedTotalPages,
      totalReceived,
      uniqueSchemeCount: seenSchemeCodes.size,
      repeatedPageDetected,
      emptyFinalPage,
      incompletePagination,
      validRecords: allValidRecords,
      invalidRecords: allInvalidRecords
    };
  }

  async function searchSchemes({ q = '', category = '', page = 1, pageSize = 50 } = {}) {
    const params = { page, page_size: pageSize };
    if (q) params.q = q;
    if (category) params.category = category;

    const data = await requestWithRetry(`${baseUrl}/api/funds/search`, { params });
    const rows = Array.isArray(data?.results)
      ? data.results
      : Array.isArray(data?.data)
        ? data.data
        : Array.isArray(data)
          ? data
          : [];

    const schemes = rows
      .map((row) => {
        const schemeCode = normalizeSchemeCode(row.scheme_code ?? row.schemeCode);
        const schemeName = normalizeNullableString(row.scheme_name ?? row.schemeName);
        if (!schemeCode || !schemeName) return null;

        const { planType, optionType } = extractVerifiedPlanAndOption({
          planType: row.plan_type ?? row.planType,
          optionType: row.option_type ?? row.optionType,
          schemeName
        });

        return {
          schemeCode,
          schemeName,
          fundHouse: normalizeNullableString(row.fund_house ?? row.fundHouse),
          isin: normalizeNullableString(row.isin),
          isinReinvest: normalizeNullableString(row.isin_reinvest ?? row.isinReinvest),
          category: normalizeNullableString(row.category),
          subCategory: normalizeNullableString(row.sub_category ?? row.subCategory),
          planType,
          optionType
        };
      })
      .filter(Boolean);

    return {
      page: Number(data?.page) || page,
      totalPages: Number(data?.total_pages) || 1,
      total: Number(data?.total) || schemes.length,
      schemes
    };
  }

  async function getSchemeDetails(schemeCode) {
    const normalized = normalizeSchemeCode(schemeCode);
    if (!normalized) {
      const err = new Error('Invalid scheme code');
      err.statusCode = 400;
      throw err;
    }

    const data = await requestWithRetry(`${baseUrl}/api/funds/${normalized}`);
    const schemeName = normalizeNullableString(data?.scheme_name ?? data?.schemeName);
    if (!schemeName) {
      const err = new Error('Provider returned incomplete scheme details');
      err.statusCode = 502;
      throw err;
    }

    const { planType, optionType } = extractVerifiedPlanAndOption({
      planType: data.plan_type ?? data.planType,
      optionType: data.option_type ?? data.optionType,
      schemeName
    });

    return {
      schemeCode: normalized,
      schemeName,
      fundHouse: normalizeNullableString(data.fund_house ?? data.fundHouse),
      isin: normalizeNullableString(data.isin),
      isinReinvest: normalizeNullableString(data.isin_reinvest ?? data.isinReinvest),
      category: normalizeNullableString(data.category),
      subCategory: normalizeNullableString(data.sub_category ?? data.subCategory),
      planType,
      optionType,
      dataSource: 'mfnav.in'
    };
  }

  async function getHistoricalNav(
    schemeCode,
    { startDate, endDate, page = 1, pageSize = 250 } = {}
  ) {
    const normalized = normalizeSchemeCode(schemeCode);
    if (!normalized) {
      const err = new Error('Invalid scheme code');
      err.statusCode = 400;
      throw err;
    }

    const params = { page, page_size: pageSize };
    if (startDate) {
      const validStart = parseIsoDateString(startDate);
      if (!validStart) {
        const err = new Error('startDate must be YYYY-MM-DD');
        err.statusCode = 400;
        throw err;
      }
      params.start_date = validStart;
    }
    if (endDate) {
      const validEnd = parseIsoDateString(endDate);
      if (!validEnd) {
        const err = new Error('endDate must be YYYY-MM-DD');
        err.statusCode = 400;
        throw err;
      }
      params.end_date = validEnd;
    }

    const data = await requestWithRetry(`${baseUrl}/api/nav/${normalized}`, { params });
    const rawHistory = Array.isArray(data?.results)
      ? data.results
      : Array.isArray(data?.data)
        ? data.data
        : Array.isArray(data?.history)
          ? data.history
          : Array.isArray(data?.nav_history)
            ? data.nav_history
            : Array.isArray(data)
              ? data
              : null;

    if (!rawHistory) {
      const err = new Error('Provider returned invalid historical NAV structure');
      err.statusCode = 502;
      throw err;
    }

    const validEntries = [];
    const invalidEntries = [];

    for (const item of rawHistory) {
      const navDate = parseIsoDateString(item?.date ?? item?.nav_date);
      const nav = parseValidNav(item?.nav);
      if (!navDate || nav === null) {
        invalidEntries.push({ item, reason: 'Invalid date or NAV value' });
        continue;
      }
      validEntries.push({
        schemeCode: normalized,
        nav,
        navDate,
        dayChangePercentage: parseOptionalNumber(
          item?.day_change_pct ?? item?.dayChangePercentage
        ),
        source: 'mfnav.in'
      });
    }

    const envelope = extractPaginatedEnvelope(
      {
        ...data,
        results: rawHistory
      },
      page,
      pageSize
    );

    return {
      schemeCode: normalized,
      schemeName: normalizeNullableString(data?.scheme_name ?? data?.schemeName),
      isin: normalizeNullableString(data?.isin),
      page: envelope.currentPage,
      totalPages: envelope.totalPages ?? page,
      hasNext: envelope.hasNext,
      validEntries,
      invalidEntries
    };
  }

  async function fetchAmfiNavSnapshot() {
    const text = await requestWithRetry(amfiUrl, { responseType: 'text' });
    const parsed = parseAmfiNavText(text);
    return {
      source: 'amfiindia.com',
      count: parsed.records.length,
      invalidCount: parsed.invalidCount,
      totalDataLines: parsed.totalDataLines,
      records: parsed.records
    };
  }

  return {
    providerName: 'mfnav.in',
    getLatestNavDate,
    fetchNavsByDate,
    fetchAllNavsForDate,
    searchSchemes,
    getSchemeDetails,
    getHistoricalNav,
    fetchAmfiNavSnapshot
  };
}

const defaultService = createMutualFundDataService();

module.exports = {
  ...defaultService,
  createMutualFundDataService,
  parseIsoDateString,
  parseAmfiDateToIso,
  parseValidNav,
  normalizeSchemeCode,
  validateAndNormalizeNavRow,
  extractVerifiedPlanAndOption,
  extractPaginatedEnvelope,
  parseAmfiNavText,
  parseAmfiSectionHeader
};
