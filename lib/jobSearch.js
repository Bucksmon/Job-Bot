const EMPLOYER_BOARDS = [
  { slug: "ziina", company: "Ziina" },
  { slug: "algodriven", company: "AlgoDriven" },
  { slug: "LeanTech", company: "Lean Technologies" },
  { slug: "asula", company: "Asula Labs" },
  { slug: "infinitefield", company: "Field Technologies" },
  { slug: "mexdigital", company: "MultiBank Group" },
  { slug: "aleroy", company: "Aleroy" },
  { slug: "sardine", company: "Sardine" }
];

const REQUEST_TIMEOUT_MS = 12000;
const ASHBY_TTL_MS = 10 * 60 * 1000;
const HIMALAYAS_TTL_MS = 15 * 60 * 1000;
const REMOTIVE_TTL_MS = 6 * 60 * 60 * 1000;
const cache = new Map();
let ashbyCache = { jobs: [], providers: [], fetchedAt: 0 };
let ashbyPromise = null;

function stripHtml(value) {
  return String(value || "")
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/\s+/g, " ")
    .trim();
}

function safeHttpsUrl(value) {
  try {
    const url = new URL(String(value || ""));
    return url.protocol === "https:" ? url.toString() : "";
  } catch {
    return "";
  }
}

function mapAshbyJob(raw, board) {
  const title = String(raw?.title || "").trim();
  const jobUrl = safeHttpsUrl(raw?.jobUrl);
  if (!title || !jobUrl || raw?.isListed === false) return null;
  const postal = raw?.address?.postalAddress || {};
  const secondary = Array.isArray(raw?.secondaryLocations)
    ? raw.secondaryLocations.map((item) => item?.location).filter(Boolean) : [];
  const location = [raw?.location, ...secondary].filter(Boolean).join(" · ") ||
    [postal.addressLocality, postal.addressRegion, postal.addressCountry].filter(Boolean).join(", ") ||
    (raw?.isRemote ? "Remote / Worldwide" : "Location not specified");
  return {
    id: "ashby:" + board.slug + ":" + (raw.id || jobUrl),
    company: board.company,
    title,
    location,
    workplaceType: String(raw.workplaceType || (raw.isRemote ? "Remote" : "Not specified")),
    employmentType: String(raw.employmentType || "Not specified"),
    seniority: "",
    isRemote: Boolean(raw.isRemote || raw.workplaceType === "Remote"),
    department: String(raw.department || ""),
    team: String(raw.team || ""),
    description: String(raw.descriptionPlain || stripHtml(raw.descriptionHtml || "")).slice(0, 18000),
    publishedAt: raw.publishedAt || null,
    jobUrl,
    applyUrl: safeHttpsUrl(raw.applyUrl) || jobUrl,
    sourceName: "Employer career page",
    sourceUrl: "https://jobs.ashbyhq.com/" + board.slug,
    compensation: String(raw.compensation?.scrapeableCompensationSalarySummary ||
      raw.compensation?.compensationTierSummary || "")
  };
}

function mapHimalayasJob(raw, countryEligible = false) {
  const title = String(raw?.title || "").trim();
  const jobUrl = safeHttpsUrl(raw?.applicationLink || raw?.url || raw?.guid);
  if (!title || !jobUrl) return null;
  const company = String(raw.companyName || raw.company?.name || "Employer");
  const location = String(raw.location || raw.locationRestrictions?.join(", ") ||
    (raw.worldwide ? "Worldwide remote" : "Remote; check country eligibility"));
  const workplaceType = "Remote";
  const employmentType = String(raw.employmentType || "Not specified");
  const salary = raw.salary || raw.salaryRange || "";
  return {
    id: "himalayas:" + String(raw.guid || raw.slug || jobUrl),
    company,
    title,
    location,
    workplaceType,
    employmentType,
    seniority: String(raw.seniority || ""),
    isRemote: true,
    countryEligible,
    department: String(raw.category || raw.categories?.join(", ") || ""),
    team: "",
    description: stripHtml(raw.description || raw.descriptionText || "").slice(0, 18000),
    publishedAt: raw.pubDate || raw.publishedAt || raw.createdAt || null,
    jobUrl: safeHttpsUrl(raw.url) || jobUrl,
    applyUrl: jobUrl,
    sourceName: "Himalayas",
    sourceUrl: "https://himalayas.app/jobs",
    compensation: typeof salary === "string" ? salary :
      [salary.min, salary.max].filter(Boolean).join(" - ")
  };
}

function mapRemotiveJob(raw) {
  const title = String(raw?.title || "").trim();
  const jobUrl = safeHttpsUrl(raw?.url);
  if (!title || !jobUrl) return null;
  return {
    id: "remotive:" + String(raw.id || jobUrl),
    company: String(raw.company_name || "Employer"),
    title,
    location: String(raw.candidate_required_location || "Remote; check country eligibility"),
    workplaceType: "Remote",
    employmentType: String(raw.job_type || "Not specified"),
    seniority: "",
    isRemote: true,
    department: String(raw.category || ""),
    team: "",
    description: stripHtml(raw.description || "").slice(0, 18000),
    publishedAt: raw.publication_date || null,
    jobUrl,
    applyUrl: jobUrl,
    sourceName: "Remotive",
    sourceUrl: "https://remotive.com/remote-jobs",
    compensation: String(raw.salary || "")
  };
}

async function fetchJson(fetchImpl, url) {
  const response = await fetchImpl(url, {
    headers: { Accept: "application/json", "User-Agent": "ResumeMatchJobSearch/1.0" },
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS)
  });
  if (!response.ok) throw new Error("HTTP " + response.status);
  return response.json();
}

async function refreshAshby(fetchImpl = fetch, boards = EMPLOYER_BOARDS) {
  const settled = await Promise.allSettled(boards.map(async (board) => {
    const url = "https://api.ashbyhq.com/posting-api/job-board/" +
      encodeURIComponent(board.slug) + "?includeCompensation=true";
    const payload = await fetchJson(fetchImpl, url);
    return (Array.isArray(payload.jobs) ? payload.jobs : [])
      .filter((job) => job.isListed !== false)
      .map((job) => mapAshbyJob(job, board)).filter(Boolean);
  }));
  const jobs = [];
  const providers = [];
  for (let i = 0; i < settled.length; i += 1) {
    const result = settled[i];
    const board = boards[i];
    if (result.status === "fulfilled") {
      jobs.push(...result.value);
      providers.push({ company: board.company, slug: board.slug, name: "Employer career page", status: "ok", count: result.value.length });
    } else {
      providers.push({ company: board.company, slug: board.slug, name: "Employer career page", status: "unavailable", count: 0 });
    }
  }
  ashbyCache = { jobs, providers, fetchedAt: Date.now() };
  return ashbyCache;
}

async function getAshby(fetchImpl, boards) {
  if (ashbyCache.fetchedAt && Date.now() - ashbyCache.fetchedAt < ASHBY_TTL_MS) return ashbyCache;
  if (!ashbyPromise) ashbyPromise = refreshAshby(fetchImpl, boards).finally(() => { ashbyPromise = null; });
  return ashbyPromise;
}

async function cachedProvider(key, ttl, loader) {
  const current = cache.get(key);
  if (current && Date.now() - current.fetchedAt < ttl) return current;
  const data = await loader();
  const result = { ...data, fetchedAt: Date.now() };
  cache.set(key, result);
  return result;
}

function countryCode(location) {
  const value = String(location || "").toLowerCase();
  if (!value || /^(any|anywhere|all|remote)$/i.test(value.trim())) return "";
  if (/\b(united arab emirates|uae|emirates|dubai|abu dhabi|sharjah)\b/.test(value)) return "AE";
  if (/\b(united states|usa|us|america)\b/.test(value)) return "US";
  if (/\b(united kingdom|uk|england|london)\b/.test(value)) return "GB";
  if (/\b(canada|toronto|vancouver)\b/.test(value)) return "CA";
  if (/\b(germany|berlin|munich)\b/.test(value)) return "DE";
  if (/\b(india|mumbai|bengaluru|bangalore)\b/.test(value)) return "IN";
  if (/\b(pakistan|islamabad|karachi|lahore)\b/.test(value)) return "PK";
  return "";
}

function normalizeWords(value) {
  return String(value || "").toLowerCase().replace(/united arab emirates/g, "uae")
    .replace(/[^a-z0-9+#.]+/g, " ").trim().split(/\s+/).filter(Boolean);
}

function matchesLocation(job, location) {
  const value = String(location || "").trim();
  if (!value || /^(any|anywhere|all)$/i.test(value)) return true;
  const haystack = normalizeWords(job.location + " " + job.description.slice(0, 1200));
  const requested = normalizeWords(value).filter((term) =>
    !["united", "arab", "emirates", "the", "city", "of"].includes(term));
  const remoteWorldwide = job.isRemote && /\b(worldwide|anywhere|global|all countries)\b/i.test(job.location);
  if (remoteWorldwide || job.countryEligible) return true;
  const locationTokens = normalizeWords(job.location);
  const locationSet = new Set(locationTokens);
  if (requested.includes("dubai") && locationSet.has("dubai")) return true;
  if ((requested.includes("uae") || requested.includes("emirates")) &&
      (locationSet.has("uae") || locationSet.has("emirates") || locationSet.has("dubai") || locationSet.has("abu"))) return true;
  return requested.some((term) => locationSet.has(term)) ||
    (job.isRemote && requested.some((term) => haystack.includes(term)));
}

function matchesDate(job, datePosted) {
  if (!datePosted || datePosted === "any") return true;
  const timestamp = Date.parse(job.publishedAt || "");
  if (!Number.isFinite(timestamp)) return false;
  const days = Number(datePosted);
  return Date.now() - timestamp <= days * 86400000;
}

function matchesEmployment(job, requested) {
  if (!requested || requested === "any") return true;
  const value = (job.employmentType + " " + job.title).toLowerCase();
  if (requested === "full-time") return /full.?time|permanent/i.test(value);
  if (requested === "part-time") return /part.?time/i.test(value);
  if (requested === "contract") return /contract|freelance|temporary/i.test(value);
  if (requested === "internship") return /intern|trainee|graduate/i.test(value);
  if (requested === "volunteer") return /volunteer/i.test(value);
  return true;
}

function matchesWorkplace(job, requested) {
  if (!requested || requested === "any") return true;
  const value = (job.workplaceType + " " + job.location).toLowerCase();
  if (requested === "remote") return job.isRemote || /remote|work from home/i.test(value);
  if (requested === "hybrid") return /hybrid/i.test(value);
  if (requested === "onsite") return /onsite|on-site|office|on site/i.test(value) && !/remote/i.test(value);
  return true;
}

function matchesSeniority(job, requested) {
  if (!requested || requested === "any") return true;
  const value = (job.seniority + " " + job.title + " " + job.description.slice(0, 1000)).toLowerCase();
  if (requested === "entry") return /entry.?level|junior|graduate|intern|trainee|0.?2 years|fresh graduate/i.test(value);
  if (requested === "mid") return /mid.?level|intermediate|2.?5 years/i.test(value);
  if (requested === "senior") return /senior|lead|principal|manager|director|5\+ years/i.test(value);
  return true;
}

function rankJob(job, query) {
  const queryTokens = [...new Set(normalizeWords(query))];
  if (!queryTokens.length) return 0;
  const titleTokens = new Set(normalizeWords(job.title));
  const descriptionTokens = new Set(normalizeWords(job.description));
  const companyTokens = new Set(normalizeWords(job.company));
  let score = 0;
  for (const token of queryTokens) {
    if (titleTokens.has(token)) score += 5;
    else if (companyTokens.has(token)) score += 1;
    else if (descriptionTokens.has(token)) score += 0.8;
  }
  return score;
}

async function loadHimalayas({ fetchImpl, query, location, employmentType, seniority }) {
  const params = new URLSearchParams();
  if (query) params.set("q", query);
  const country = countryCode(location);
  if (country) params.set("country", country);
  if (employmentType && employmentType !== "any") {
    const values = { "full-time": "Full Time", "part-time": "Part Time", contract: "Contractor", internship: "Intern", volunteer: "Volunteer" };
    if (values[employmentType]) params.set("employment_type", values[employmentType]);
  }
  if (seniority === "entry") params.set("seniority", "Entry-level");
  if (seniority === "mid") params.set("seniority", "Mid-level");
  if (seniority === "senior") params.set("seniority", "Senior");
  params.set("sort", "recent");
  params.set("page", "1");
  const key = "himalayas:" + params.toString();
  return cachedProvider(key, HIMALAYAS_TTL_MS, async () => {
    const pages = await Promise.all([1, 2, 3, 4, 5].map(async (page) => {
      const pageParams = new URLSearchParams(params);
      pageParams.set("page", String(page));
      const payload = await fetchJson(fetchImpl, "https://himalayas.app/jobs/api/search?" + pageParams.toString());
      return Array.isArray(payload.jobs) ? payload.jobs : Array.isArray(payload.data) ? payload.data : [];
    }));
    const rawJobs = pages.flat();
    return {
      jobs: rawJobs.map((job) => mapHimalayasJob(job, Boolean(country))).filter(Boolean),
      provider: { name: "Himalayas", status: "ok", count: rawJobs.length, sourceUrl: "https://himalayas.app/jobs" }
    };
  });
}

async function loadRemotive({ fetchImpl }) {
  const params = new URLSearchParams({ limit: "100" });
  const key = "remotive:all";
  return cachedProvider(key, REMOTIVE_TTL_MS, async () => {
    const payload = await fetchJson(fetchImpl, "https://remotive.com/api/remote-jobs?" + params.toString());
    const rawJobs = Array.isArray(payload.jobs) ? payload.jobs : [];
    return { jobs: rawJobs.map(mapRemotiveJob).filter(Boolean), provider: { name: "Remotive", status: "ok", count: rawJobs.length, sourceUrl: "https://remotive.com/remote-jobs" } };
  });
}

export async function searchEmployerJobs({
  query = "",
  location = "Dubai, UAE",
  workMode = "any",
  employmentType = "any",
  seniority = "any",
  datePosted = "any",
  sort = "relevance",
  page = 1,
  pageSize = 20,
  fetchImpl = fetch,
  boards = EMPLOYER_BOARDS,
  limit = 60
} = {}) {
  const results = await Promise.allSettled([
    getAshby(fetchImpl, boards),
    loadHimalayas({ fetchImpl, query, location, employmentType, seniority }),
    loadRemotive({ fetchImpl })
  ]);
  const allJobs = [];
  const providers = [];
  const sourceLabels = ["Employer career pages", "Himalayas", "Remotive"];
  for (let index = 0; index < results.length; index += 1) {
    const result = results[index];
    if (result.status === "fulfilled") {
      allJobs.push(...result.value.jobs);
      if (result.value.providers) providers.push(...result.value.providers);
      if (result.value.provider) providers.push(result.value.provider);
    } else {
      providers.push({ name: sourceLabels[index], status: "unavailable", count: 0 });
    }
  }
  const unique = new Map();
  for (const job of allJobs) {
    const key = job.jobUrl || job.id;
    if (!unique.has(key)) unique.set(key, job);
  }
  const normalizedQuery = String(query || "").trim();
  const filtered = [...unique.values()]
    .filter((job) => matchesLocation(job, location))
    .filter((job) => matchesWorkplace(job, workMode))
    .filter((job) => matchesEmployment(job, employmentType))
    .filter((job) => matchesSeniority(job, seniority))
    .filter((job) => matchesDate(job, datePosted))
    .map((job) => ({ ...job, relevance: rankJob(job, normalizedQuery) }))
    .filter((job) => !normalizeWords(normalizedQuery).length || job.relevance > 0)
    .sort((a, b) => {
      if (sort === "oldest") return Date.parse(a.publishedAt || 0) - Date.parse(b.publishedAt || 0);
      if (sort === "company") return a.company.localeCompare(b.company);
      if (sort === "relevance" && b.relevance !== a.relevance) return b.relevance - a.relevance;
      return Date.parse(b.publishedAt || 0) - Date.parse(a.publishedAt || 0);
    });
  const total = filtered.length;
  const safePageSize = Math.max(5, Math.min(50, Number(pageSize) || 20));
  const safePage = Math.max(1, Number(page) || 1);
  const jobs = filtered.slice((safePage - 1) * safePageSize, safePage * safePageSize)
    .slice(0, Math.max(1, Math.min(100, Number(limit) || 60)))
    .map(({ relevance, ...job }) => job);
  return {
    jobs,
    total,
    page: safePage,
    pageSize: safePageSize,
    hasMore: safePage * safePageSize < total,
    fetchedAt: new Date().toISOString(),
    providers,
    source: "Employer career pages, Himalayas and Remotive",
    notice: "Remote listings can have country restrictions. Check the original posting before applying."
  };
}

export function resetJobSearchCache() {
  cache.clear();
  ashbyCache = { jobs: [], providers: [], fetchedAt: 0 };
  ashbyPromise = null;
}

export const employerBoards = EMPLOYER_BOARDS;
