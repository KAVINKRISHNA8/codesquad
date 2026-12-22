import { TOPIC_ROADMAPS, COURSE_TRACKS } from '../data/roadmaps.js';

export function getCourseProgressAndBadges({ currentUser, member }) {
  const storageKey = `codesquad_roadmap_done_${currentUser?.id || 'guest'}`;
  let manualDone = {};
  try {
    const raw = localStorage.getItem(storageKey);
    manualDone = raw ? JSON.parse(raw) : {};
  } catch {
    manualDone = {};
  }

  const subs = member?.leetcode?.recentSubmissions || [];
  const autoLeetSlugs = new Set(
    subs.map((s) => String(s.slug || '').toLowerCase().trim()).filter(Boolean)
  );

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
        const isAuto =
          p.platform === 'leetcode' && p.slug && autoLeetSlugs.has(p.slug.toLowerCase());
        if (isAuto || manualDone[p.id]) done++;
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
