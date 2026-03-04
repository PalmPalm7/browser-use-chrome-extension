/**
 * Indeed job search task definitions.
 */

export function searchJobs({ keywords, location, jobType = '', postedWithin = '' }) {
  let url = `https://www.indeed.com/jobs?q=${encodeURIComponent(keywords)}`;
  if (location) url += `&l=${encodeURIComponent(location)}`;
  if (jobType === 'fulltime') url += '&jt=fulltime';
  else if (jobType === 'parttime') url += '&jt=parttime';
  else if (jobType === 'contract') url += '&jt=contract';
  else if (jobType === 'internship') url += '&jt=internship';
  if (postedWithin === '24h') url += '&fromage=1';
  else if (postedWithin === '3days') url += '&fromage=3';
  else if (postedWithin === 'week') url += '&fromage=7';
  else if (postedWithin === 'month') url += '&fromage=30';

  return {
    name: 'indeed-job-search',
    startUrl: url,
    instructions: `You are searching for jobs on Indeed. You are already on the search results page.

Your goal:
1. Read the job listings on the page.
2. For each job listing, click on it to view details in the side panel or detail page.
3. Extract the following for each job:
   - Job title
   - Company name
   - Location
   - Salary (if shown)
   - Job type (full-time, contract, etc.)
   - Posted date
   - Job description summary (first 200 chars)
   - Key qualifications
4. Use ACTION: extract {...} with each job's data.
5. Process at least the first 10 jobs, scrolling if needed.
6. When done, use ACTION: done with a summary.

Indeed may show cookie banners or popups — dismiss them.
Job details often appear in a right panel; read from there.`,
    outputHint: '{"summary": "Found N jobs", "totalExtracted": N}',
  };
}
