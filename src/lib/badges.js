import { TOPIC_ROADMAPS, COURSE_TRACKS } from '../data/roadmaps.js';

export function getCourseProgressAndBadges({ member }) {
  const lcSubs = member?.leetcode?.recentSubmissions || [];
  const gfgSubs = member?.gfg?.recentSubmissions || [];
  const autoLeetSlugs = new Set([
    ...(Array.isArray(member?.solvedSlugs) ? member.solvedSlugs : []),
    ...lcSubs.map((s) => String(s.slug || '').toLowerCase().trim()).filter(Boolean),
  ]);
  const autoGfgTitles = new Set([
    ...(Array.isArray(member?.gfgSolvedTitles) ? member.gfgSolvedTitles : []),
    ...gfgSubs.map((s) => String(s.title || '').toLowerCase().trim()).filter(Boolean),
  ]);

  const topicMap = new Map(TOPIC_ROADMAPS.map((t) => [t.id, t]));
  const earnedBadges = [];
  const courseProgress = [];

  for (const course of COURSE_TRACKS) {
    let total = 0;
    let done = 0;
    for (const tid of course.topicIds) {
      const topic = topicMap.get(tid);
      if (!topic) continue;
      for (const p of topic.problems) {
        total++;
        const isLc =
          p.platform === 'leetcode' && p.slug && autoLeetSlugs.has(p.slug.toLowerCase());
        const isGfg =
          p.platform === 'gfg' && autoGfgTitles.has(String(p.title || '').toLowerCase().trim());
        if (isLc || isGfg) done++;
      }
    }
    const pct = total > 0 ? Math.round((done / total) * 100) : 0;
    const tier = total >= 250 ? 'master' : total >= 75 ? 'bundle' : 'topic';
    const entry = {
      id: course.id,
      title: course.title,
      level: course.level,
      done,
      total,
      pct,
      tier,
      completed: total > 0 && done >= total,
    };
    courseProgress.push(entry);
    if (entry.completed) {
      earnedBadges.push(entry);
    }
  }

  return { earnedBadges, courseProgress };
}
