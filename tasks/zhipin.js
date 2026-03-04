/**
 * Boss Zhipin (BOSS直聘) job search task definitions.
 */

export function searchJobs({ keywords, city = '', salary = '', experience = '' }) {
  let url = `https://www.zhipin.com/web/geek/job?query=${encodeURIComponent(keywords)}`;
  if (city) url += `&city=${encodeURIComponent(city)}`;

  return {
    name: 'zhipin-job-search',
    startUrl: url,
    instructions: `你正在使用BOSS直聘搜索工作。你已经在搜索结果页面。

Your goal (respond in English, but read Chinese content on the page):
1. Read the job listings (职位列表) on the page.
2. For each job card, click to view details.
3. Extract the following for each job:
   - Job title (职位名称)
   - Company name (公司名称)
   - Salary range (薪资范围)
   - Location/district (工作地点)
   - Experience required (经验要求)
   - Education required (学历要求)
   - Company size (公司规模)
   - Company industry (公司行业)
   - Job description summary (职位描述, first 200 chars)
   - Skills/tags (技能标签)
   - HR/Boss name and title (招聘者信息)
4. Use ACTION: extract {...} with each job's data.
5. Process at least the first 10 jobs, scrolling if needed.
6. When done, use ACTION: done with a summary.

BOSS直聘 may require login for some features. If you encounter a login wall,
extract what you can from the search results page without clicking into details.
The page is in Chinese — read and understand the Chinese content but output data in English.
${salary ? `Filter for salary range: ${salary}` : ''}
${experience ? `Filter for experience level: ${experience}` : ''}`,
    outputHint: '{"summary": "Found N jobs on Zhipin", "totalExtracted": N}',
  };
}
