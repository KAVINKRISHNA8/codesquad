import { ShieldCheck, Shield, User } from 'lucide-react';

export const ROLE_RANK = {
  user: 1,
  officer: 2,
  admin: 3,
};

export function hasRole(currentRole, requiredRole) {
  if (!currentRole) return false;
  return (ROLE_RANK[currentRole] || 0) >= (ROLE_RANK[requiredRole] || 99);
}

export const ROLE_META = {
  admin: {
    label: 'Admin',
    icon: ShieldCheck,
    badgeClasses: 'border-purple-500/45 bg-purple-500/15 text-purple-300',
    pillClasses: 'bg-purple-500/20 text-purple-200 border-purple-500/40',
    description: 'Full control over squad, alert settings, roles, and accounts.',
  },
  officer: {
    label: 'Officer',
    icon: Shield,
    badgeClasses: 'border-sky-500/45 bg-sky-500/15 text-sky-300',
    pillClasses: 'bg-sky-500/20 text-sky-200 border-sky-500/40',
    description: 'Add/edit members, send reminders, toggle alerts, and log solves.',
  },
  user: {
    label: 'User',
    icon: User,
    badgeClasses: 'border-slate-600/60 bg-slate-800/80 text-slate-300',
    pillClasses: 'bg-slate-800 text-slate-200 border-slate-700',
    description: 'View leaderboard/progress, sync stats, and log own solves.',
  },
};
