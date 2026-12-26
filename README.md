# Resume Match

A small resume and job-description matcher.

Upload a PDF, DOCX, or legacy DOC resume, paste a job description, review the keyword alignment, and receive copy-ready CV edits to apply manually.

## Architecture

- **Frontend:** Plain HTML, CSS and JavaScript hosted on GitHub Pages.
- **Backend:** Node.js and Express hosted on Render.
- **Resume parsing:** `pdfjs-dist`, `mammoth`, and `word-extractor`.
- **Tailoring suggestions:** copy-ready, evidence-based CV content for manual editing.
- **Analysis:** Transparent keyword matching and resume evidence selection. No ML model or external AI API is required.

## What it does

1. Extracts text from PDF, modern Word DOCX, and legacy Word DOC resumes.
2. Finds recognised skills and terms in the job description.
3. Shows keyword overlap, missing terms, and resume evidence.
4. Creates copy-ready suggestions for the professional summary, skills, relevant experience bullets, and projects.
5. Separately flags job-description terms that were not found in the resume. These must only be added when the candidate can genuinely support them.

The match percentage is an indicative keyword-alignment estimate based on recognised terms, not a score from a specific ATS. ATS products use different parsing and ranking rules, so no third-party ATS score or 100% pass can be guaranteed. The app checks whether a source PDF has selectable text and a clear reading structure. Suggested text is grounded in the resume and intended to be reviewed and manually added to the original document.

The tool must never be used to add skills, qualifications, employers, achievements, or years of experience that are not true.

## Run locally

Requirements: Node.js 22 or newer.

```bash
npm install
cp .env.example .env
npm start
```

The API listens on port 10000 by default. For local frontend testing, serve the `site` folder with a static server and change `site/config.js` to:

```js
window.JOBBOT_API_BASE = "http://localhost:10000";
```

Run tests:

```bash
npm test
```

## Deploy the backend to Render

The root `render.yaml` defines a Node.js web service.

1. Connect GitHub to Render. In Render **Account Settings → Git Deployment Credentials**, add GitHub and authorize access to this repository.
2. If Render uses its GitHub App, make sure `FurqanNadir/Job-Bot` is included in the app installation's repository access list.
3. Create a Blueprint from this repository, or create a Web Service connected to it.
4. Use the repository root as the service root.
5. Build command: `npm install`
6. Start command: `npm start`
7. Health check path: `/api/health`
8. Set `FRONTEND_ORIGINS` to the exact GitHub Pages origin (origin only, without a path).

After Render creates the service, copy its actual `onrender.com` URL into `site/config.js` as `window.JOBBOT_API_BASE`, then push that change.

The free Render web-service plan can spin down after 15 minutes of inactivity; the first request after a spin-down can take around a minute to wake the service. Upgrade the service plan to avoid this limitation.

## Deploy the frontend to GitHub Pages

1. Open repository **Settings → Pages**.
2. Under **Build and deployment**, set the source to **GitHub Actions**.
3. Push to `main`; `.github/workflows/pages.yml` publishes the `site` folder.
4. Check the Actions tab for the Pages deployment URL.

GitHub Pages is available for public repositories on GitHub Free. A private repository requires GitHub Pro, Team, or Enterprise. If the Pages setting is unavailable for this private repository, either upgrade the GitHub plan or publish the static `site` folder from a separate public repository. The API can remain private.

## Privacy

Resume files are uploaded to the Render API for parsing in memory. The app does not write uploaded resumes or extracted resume text to disk or a database. The app returns analysis and suggested text directly to the browser; users update their own CV manually. Do not upload a resume unless you are comfortable sending it to the configured backend.

The API has an 8 MB upload limit, CORS origin restrictions, and a per-IP request limit.

## Job discovery

The job finder combines three public sources from the Node.js backend:

- **Direct employer career boards:** a curated list of public Ashby boards, currently maintained in `lib/jobSearch.js`.
- **Himalayas:** remote roles with keyword, country, seniority and employment-type search. The integration keeps the original job/source links and applies the country filter server-side.
- **Remotive:** a cached feed of remote vacancies. The feed is refreshed at most every six hours and filtered locally to respect the provider's request guidance.

The frontend offers free-text role searches, location, work arrangement, employment type, experience level, date posted, sort order, category shortcuts and paginated results. The API de-duplicates postings and returns the original application links and source attribution.

- Endpoint: `GET /api/jobs?q=Cybersecurity&location=Dubai%2C%20UAE&workMode=remote&seniority=entry`
- Clear the location or enter `Any` to browse worldwide remote roles. Remote jobs can still have country or timezone restrictions; check the original listing.
- Coverage is broader than the original employer-only search, but it is not every vacancy on the internet. Some employers use private ATS feeds or platforms that do not provide public APIs. An empty result does not prove there are no openings elsewhere.
- Listings can close or change after retrieval. Confirm status, eligibility, salary and requirements on the original posting before applying.

## Resume parsing and ATS checks

PDF text is reconstructed from its text-run coordinates so words in separate visual runs (for example a job title and right-aligned date) are separated correctly. The analysis response also returns document-readability checks for extracted text, contact details, standard sections, dates, layout and achievement bullets. These are practical diagnostics, not a score from any employer's ATS.

## Applying suggested CV edits

The app provides separate copy-ready fields for a professional summary, skills already detected in the resume, and existing work/project bullets to prioritise. It also lists unrecognised job-description terms for manual verification. Missing terms are not automatically written into the CV: only add them when supported by genuine skills or experience. The app does not generate or export a replacement resume file.