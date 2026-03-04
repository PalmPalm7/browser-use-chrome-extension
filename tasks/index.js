/**
 * Task registry — maps platform + action to task builders.
 */

import * as linkedin from './linkedin.js';
import * as indeed from './indeed.js';
import * as zhipin from './zhipin.js';

export const PLATFORMS = {
  linkedin: {
    name: 'LinkedIn',
    icon: '💼',
    actions: {
      searchJobs: { label: 'Search Jobs', builder: linkedin.searchJobs },
      searchCandidates: { label: 'Search Candidates', builder: linkedin.searchCandidates },
    },
  },
  indeed: {
    name: 'Indeed',
    icon: '🔍',
    actions: {
      searchJobs: { label: 'Search Jobs', builder: indeed.searchJobs },
    },
  },
  zhipin: {
    name: 'BOSS直聘',
    icon: '🤝',
    actions: {
      searchJobs: { label: 'Search Jobs', builder: zhipin.searchJobs },
    },
  },
};

/**
 * Build a custom/freeform task for any page.
 */
export function buildCustomTask(instructions, startUrl = '') {
  return {
    name: 'custom',
    startUrl,
    instructions,
    outputHint: '{"results": [...]}',
  };
}
