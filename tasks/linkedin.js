/**
 * LinkedIn job search task definitions.
 */

export function searchJobs({ keywords, location, remote = false, postedWithin = '' }) {
  let url = `https://www.linkedin.com/jobs/search/?keywords=${encodeURIComponent(keywords)}`;
  if (location) url += `&location=${encodeURIComponent(location)}`;
  if (remote) url += '&f_WT=2';  // Remote filter
  if (postedWithin === '24h') url += '&f_TPR=r86400';
  else if (postedWithin === 'week') url += '&f_TPR=r604800';
  else if (postedWithin === 'month') url += '&f_TPR=r2592000';

  return {
    name: 'linkedin-job-search',
    startUrl: url,
    instructions: `You are searching for jobs on LinkedIn. You are already on the search results page.

Your goal:
1. Read the job listings visible on the page.
2. For each job listing, click on it to see the details.
3. Extract the following for each job:
   - Job title
   - Company name
   - Location
   - Posted date
   - Job description summary (first 200 chars)
   - Required skills/qualifications (if visible)
   - Salary range (if shown)
   - Application URL or "Easy Apply" status
4. After extracting each job, use ACTION: extract {...} with the job data.
5. Process at least the first 10 jobs visible, scrolling if needed.
6. When done, use ACTION: done with a summary.

Navigate carefully — LinkedIn may show modals or popups. Close them and continue.
If a job card is not clickable, scroll down and try the next one.`,
    outputHint: '{"summary": "Found N jobs matching criteria", "totalExtracted": N}',
  };
}

export function searchCandidates({ title, location, company = '' }) {
  let url = `https://www.linkedin.com/search/results/people/?keywords=${encodeURIComponent(title)}`;
  if (location) url += `&origin=FACETED_SEARCH&geoUrn=${encodeURIComponent(location)}`;

  return {
    name: 'linkedin-candidate-search',
    startUrl: url,
    instructions: `You are searching for candidates/professionals on LinkedIn.

Your goal:
1. Read the people search results on the page.
2. For each person, extract:
   - Full name
   - Current title/headline
   - Location
   - Current company
   - Connection degree (1st, 2nd, 3rd)
   - Profile URL (from the link)
3. Use ACTION: extract {...} for each person.
4. Process at least the first 10 results, scrolling if needed.
5. When done, use ACTION: done with a summary.
${company ? `\nFocus on candidates who work at or have worked at: ${company}` : ''}`,
    outputHint: '{"summary": "Found N candidates", "totalExtracted": N}',
  };
}
