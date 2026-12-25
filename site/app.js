const apiBase = (window.JOBBOT_API_BASE || "").replace(/\/$/, "");

const fileInput = document.querySelector("#resume-file");
const dropZone = document.querySelector("#drop-zone");
const uploadTitle = document.querySelector("#upload-title");
const uploadSubtitle = document.querySelector("#upload-subtitle");
const filePill = document.querySelector("#file-pill");
const jobTitleInput = document.querySelector("#job-title");
const jobDescriptionInput = document.querySelector("#job-description");
const characterCount = document.querySelector("#character-count");
const analyzeButton = document.querySelector("#analyze-button");
const resultsSection = document.querySelector("#results");
const toast = document.querySelector("#toast");
const summaryDraft = document.querySelector("#summary-draft");

fileInput.accept = ".pdf,.docx,.doc,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document";

let selectedFile = null;
let toastTimer;

function showToast(message) {
  toast.textContent = message;
  toast.classList.add("visible");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove("visible"), 3200);
}

function setSelectedFile(file) {
  if (!file) return;

  const validExtension = /\.(pdf|docx|doc)$/i.test(file.name);
  if (!validExtension) {
    selectedFile = null;
    filePill.hidden = true;
    fileInput.value = "";
    showToast("Please choose a PDF, DOCX, or DOC resume.");
    return;
  }

  if (file.size > 8 * 1024 * 1024) {
    showToast("Your resume must be smaller than 8 MB.");
    return;
  }

  selectedFile = file;
  uploadTitle.textContent = "Resume ready";
  uploadSubtitle.textContent = "You can choose a different file any time";
  filePill.hidden = false;
  filePill.textContent = `${file.name} · ${(file.size / 1024).toFixed(0)} KB`;
}

fileInput.addEventListener("change", () => setSelectedFile(fileInput.files?.[0]));

for (const eventName of ["dragenter", "dragover"]) {
  dropZone.addEventListener(eventName, (event) => {
    event.preventDefault();
    dropZone.classList.add("dragging");
  });
}

for (const eventName of ["dragleave", "drop"]) {
  dropZone.addEventListener(eventName, (event) => {
    event.preventDefault();
    dropZone.classList.remove("dragging");
  });
}

dropZone.addEventListener("drop", (event) => {
  const file = event.dataTransfer?.files?.[0];
  setSelectedFile(file);
});

jobDescriptionInput.addEventListener("input", () => {
  characterCount.textContent = `${jobDescriptionInput.value.length.toLocaleString()} / 30,000`;
});

function addTags(container, values, missing = false) {
  container.replaceChildren();

  if (!values.length) {
    const empty = document.createElement("span");
    empty.className = "empty-tags";
    empty.textContent = missing
      ? "No missing recognised keywords."
      : "No matching keywords identified yet.";
    container.append(empty);
    return;
  }

  for (const value of values) {
    const tag = document.createElement("span");
    tag.className = missing ? "tag missing" : "tag";
    tag.textContent = value;
    container.append(tag);
  }
}

function renderResults(payload) {
  const { analysis } = payload;

  document.querySelector("#score-value").textContent =
    analysis.score === null ? "—" : `${analysis.score}%`;

  document.querySelector("#score-ring").style.setProperty(
    "--score",
    analysis.score === null ? 0 : analysis.score
  );

  document.querySelector("#score-heading").textContent =
    analysis.score === null ? "Not enough recognised keywords" :
    analysis.score >= 75 ? "Strong keyword overlap" :
    analysis.score >= 45 ? "Some relevant terms found" :
    "More alignment may be needed";

  const detectedResumeSkills = analysis.resumeSkills || analysis.resumeKeywords || [];
  document.querySelector("#score-description").textContent =
    analysis.score === null
      ? `We extracted ${detectedResumeSkills.length} skills from your resume, but could not recognise any job-specific terms. Try including the job's technical requirements or responsibilities.`
      : analysis.score === 0
        ? `We found ${detectedResumeSkills.length} skills in your resume and ${analysis.jobKeywordCount} recognised job terms, but no direct overlap. Review the evidence and gaps below; related wording may still describe the same capability.`
        : `Matched ${analysis.matchedKeywords.length} of ${analysis.jobKeywordCount} recognised job terms. We also detected ${detectedResumeSkills.length} skills in your resume.`;

  document.querySelector("#resume-skill-count").textContent = detectedResumeSkills.length;
  document.querySelector("#matched-count").textContent = analysis.matchedKeywords.length;
  document.querySelector("#missing-count").textContent = analysis.missingKeywords.length;

  addTags(document.querySelector("#resume-skill-list"), detectedResumeSkills);
  addTags(document.querySelector("#matched-list"), analysis.matchedKeywords);
  addTags(document.querySelector("#missing-list"), analysis.missingKeywords, true);

  const evidenceList = document.querySelector("#evidence-list");
  evidenceList.replaceChildren();

  if (!analysis.evidence.length) {
    const item = document.createElement("li");
    item.textContent = "No achievement-style lines could be confidently extracted. Review your experience and project sections manually.";
    evidenceList.append(item);
  } else {
    for (const evidence of analysis.evidence) {
      const item = document.createElement("li");
      item.textContent = evidence;
      evidenceList.append(item);
    }
  }

  const auditList = document.querySelector("#audit-list");
  auditList.replaceChildren();

  for (const check of payload.resumeAudit?.checks || []) {
    const item = document.createElement("li");
    item.className = "audit-item " + check.status;

    const status = document.createElement("span");
    status.className = "audit-status";
    status.textContent = check.status === "pass" ? "PASS" :
      check.status === "review" ? "REVIEW" : "INFO";

    const body = document.createElement("div");
    const heading = document.createElement("strong");
    heading.textContent = check.label;
    const detail = document.createElement("p");
    detail.textContent = check.detail;
    body.append(heading, detail);
    item.append(status, body);
    auditList.append(item);
  }

  const suggestions = analysis.suggestedEdits || {};
  summaryDraft.value = suggestions.summary || analysis.summaryDraft || "";
  summaryDraft.placeholder = summaryDraft.value
    ? ""
    : "No evidence-backed summary could be assembled. Draft one manually using facts from your CV.";

  document.querySelector("#skills-draft").value = suggestions.skillsText || "";
  document.querySelector("#experience-draft").value =
    (suggestions.experienceBullets || []).map((line) => "- " + line).join("\n");
  document.querySelector("#projects-draft").value =
    (suggestions.projectBullets || []).map((line) => "- " + line).join("\n");
  addTags(document.querySelector("#verify-terms"), suggestions.termsToVerify || [], true);
  document.querySelector("#method-note").textContent = analysis.notes.join(" ");
  resultsSection.hidden = false;
  resultsSection.scrollIntoView({ behavior: "smooth", block: "start" });
}

const jobQueryInput = document.querySelector("#job-query");
const jobLocationInput = document.querySelector("#job-location");
const searchJobsButton = document.querySelector("#search-jobs");
const jobResults = document.querySelector("#job-results");
const jobList = document.querySelector("#job-list");

function formatPublishedDate(value) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return "Published " + new Intl.DateTimeFormat(undefined, {
    day: "numeric",
    month: "short",
    year: "numeric"
  }).format(date);
}

const jobWorkMode = document.querySelector("#job-work-mode");
const jobEmploymentType = document.querySelector("#job-employment-type");
const jobSeniority = document.querySelector("#job-seniority");
const jobDatePosted = document.querySelector("#job-date-posted");
const jobSort = document.querySelector("#job-sort");
const jobPagination = document.querySelector("#job-pagination");
const jobAttribution = document.querySelector("#job-attribution");
let currentJobPage = 1;
let currentJobPageSize = 20;

function renderJobs(payload) {
  jobList.replaceChildren();
  const count = Number(payload.total || 0);
  document.querySelector("#job-results-count").textContent =
    count.toLocaleString() + (count === 1 ? " opening found" : " openings found");

  const workingProviders = (payload.providers || []).filter((item) =>
    item.status === "ok" || item.status === "cached"
  );
  document.querySelector("#job-results-source").textContent =
    workingProviders.length + " sources · " +
    workingProviders.reduce((sum, item) => sum + Number(item.count || 0), 0).toLocaleString() +
    " listings checked";

  currentJobPage = Number(payload.page || currentJobPage);
  currentJobPageSize = Number(payload.pageSize || currentJobPageSize);
  const totalPages = Math.max(1, Math.ceil(count / currentJobPageSize));
  jobPagination.hidden = count <= currentJobPageSize;
  document.querySelector("#job-page-label").textContent =
    "Page " + currentJobPage + " of " + totalPages;
  document.querySelector("#job-prev-page").disabled = currentJobPage <= 1;
  document.querySelector("#job-next-page").disabled = !payload.hasMore;

  const sourceNames = workingProviders.map((item) => item.name || item.company).filter(Boolean);
  jobAttribution.textContent = sourceNames.length
    ? "Sources: " + [...new Set(sourceNames)].join(", ") +
      ". Listings link to the original employer or job board. Remote roles may have country restrictions."
    : "Listings link to their original job board. Always confirm eligibility and details before applying.";

  if (!count) {
    const empty = document.createElement("p");
    empty.className = "job-empty";
    empty.textContent = "No matching openings were found. Try a broader job title, choose Any location, or remove one of the filters.";
    jobList.append(empty);
    jobResults.hidden = false;
    return;
  }

  for (const job of payload.jobs || []) {
    const card = document.createElement("article");
    card.className = "job-card";

    const top = document.createElement("div");
    top.className = "job-card-top";

    const identity = document.createElement("div");
    const company = document.createElement("span");
    company.className = "job-company";
    company.textContent = job.company || "Employer";

    const title = document.createElement("h3");
    title.textContent = job.title;
    identity.append(company, title);

    const type = document.createElement("span");
    type.className = "job-type";
    type.textContent = job.workplaceType || (job.isRemote ? "Remote" : "Workplace not specified");
    top.append(identity, type);

    const meta = document.createElement("div");
    meta.className = "job-meta";
    [job.location, job.employmentType, job.seniority, formatPublishedDate(job.publishedAt), job.compensation]
      .filter(Boolean)
      .forEach((value) => {
        const item = document.createElement("span");
        item.textContent = value;
        meta.append(item);
      });

    const description = document.createElement("p");
    description.className = "job-description-preview";
    description.textContent = (job.description || "The employer has not provided a plain-text job description.")
      .slice(0, 420);

    const actions = document.createElement("div");
    actions.className = "job-card-actions";

    const loadButton = document.createElement("button");
    loadButton.type = "button";
    loadButton.className = "job-use-button";
    loadButton.textContent = "Compare with my CV";
    loadButton.addEventListener("click", () => {
      jobTitleInput.value = job.title;
      jobDescriptionInput.value = job.description || "";
      jobDescriptionInput.dispatchEvent(new Event("input", { bubbles: true }));
      document.querySelector("#resume-workspace").scrollIntoView({ behavior: "smooth", block: "start" });
      jobDescriptionInput.focus({ preventScroll: true });
      showToast("Job details added. Upload your CV to review the match.");
    });
    actions.append(loadButton);

    if (job.sourceName && job.sourceUrl) {
      const source = document.createElement("a");
      source.className = "job-link job-source-link";
      source.href = job.sourceUrl;
      source.target = "_blank";
      source.rel = "noopener noreferrer";
      source.textContent = "Source: " + job.sourceName;
      actions.append(source);
    }

    for (const [label, url] of [
      ["View posting", job.jobUrl],
      ["Apply", job.applyUrl]
    ]) {
      if (!url) continue;
      const link = document.createElement("a");
      link.className = "job-link";
      link.href = url;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      link.textContent = label;
      actions.append(link);
    }

    card.append(top, meta, description, actions);
    jobList.append(card);
  }
  jobResults.hidden = false;
}

async function performJobSearch(page = 1) {
  if (!apiBase) {
    showToast("The job search service has not been configured.");
    return;
  }

  const params = new URLSearchParams({
    q: jobQueryInput.value.trim(),
    location: jobLocationInput.value.trim() || "Any",
    workMode: jobWorkMode.value,
    employmentType: jobEmploymentType.value,
    seniority: jobSeniority.value,
    datePosted: jobDatePosted.value,
    sort: jobSort.value,
    page: String(page),
    pageSize: String(currentJobPageSize)
  });

  searchJobsButton.disabled = true;
  searchJobsButton.querySelector("span").textContent = "Searching…";
  jobResults.hidden = false;
  jobList.replaceChildren();

  const loading = document.createElement("p");
  loading.className = "job-empty";
  loading.textContent = "Searching employer career pages and remote job boards…";
  jobList.append(loading);

  try {
    const response = await fetch(apiBase + "/api/jobs?" + params.toString());
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(payload.error || "Could not retrieve job listings.");
    renderJobs(payload);
    showToast("Job search complete.");
  } catch (error) {
    jobList.replaceChildren();
    const message = document.createElement("p");
    message.className = "job-empty";
    message.textContent = error.message || "Could not connect to the job search service.";
    jobList.append(message);
    showToast(error.message || "Job search failed.");
  } finally {
    searchJobsButton.disabled = false;
    searchJobsButton.querySelector("span").textContent = "Search jobs";
  }
}

searchJobsButton.addEventListener("click", () => performJobSearch(1));
document.querySelector("#job-prev-page").addEventListener("click", () => {
  if (currentJobPage > 1) performJobSearch(currentJobPage - 1);
});
document.querySelector("#job-next-page").addEventListener("click", () => {
  performJobSearch(currentJobPage + 1);
});

for (const input of [jobQueryInput, jobLocationInput]) {
  input.addEventListener("keydown", (event) => {
    if (event.key === "Enter") performJobSearch(1);
  });
}
for (const filter of [jobWorkMode, jobEmploymentType, jobSeniority, jobDatePosted, jobSort]) {
  filter.addEventListener("change", () => {
    if (!jobResults.hidden) performJobSearch(1);
  });
}
for (const shortcut of document.querySelectorAll("[data-job-query]")) {
  shortcut.addEventListener("click", () => {
    jobQueryInput.value = shortcut.dataset.jobQuery || "";
    performJobSearch(1);
  });
}

analyzeButton.addEventListener("click", async () => {
  if (!apiBase) {
    showToast("The backend URL has not been configured yet.");
    return;
  }

  const description = jobDescriptionInput.value.trim();

  if (!selectedFile) {
    showToast("Upload your resume first.");
    return;
  }

  if (description.length < 100) {
    showToast("Paste a fuller job description (at least 100 characters).");
    jobDescriptionInput.focus();
    return;
  }

  const formData = new FormData();
  formData.append("resume", selectedFile);
  formData.append("jobTitle", jobTitleInput.value.trim());
  formData.append("jobDescription", description);

  analyzeButton.disabled = true;
  analyzeButton.querySelector("span").textContent = "Reviewing your details…";

  try {
    const response = await fetch(`${apiBase}/api/analyze`, {
      method: "POST",
      body: formData
    });

    const payload = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(payload.error || "Could not analyze the resume.");

    renderResults(payload);
    showToast("Analysis complete.");
  } catch (error) {
    showToast(error.message || "Could not connect to the analysis service.");
  } finally {
    analyzeButton.disabled = false;
    analyzeButton.querySelector("span").textContent = "Review my match";
  }
});

async function copySuggestion(targetId) {
  const field = document.getElementById(targetId);
  if (!field?.value.trim()) {
    showToast("There is no suggested text to copy for this section.");
    return;
  }

  try {
    await navigator.clipboard.writeText(field.value);
    showToast("Suggested text copied.");
  } catch {
    field.select();
    document.execCommand("copy");
    showToast("Suggested text copied.");
  }
}

for (const button of document.querySelectorAll(".copy-suggestion")) {
  button.addEventListener("click", () => copySuggestion(button.dataset.copyTarget));
}

document.querySelector("#start-over").addEventListener("click", () => {
  resultsSection.hidden = true;
  window.scrollTo({ top: 0, behavior: "smooth" });
});
