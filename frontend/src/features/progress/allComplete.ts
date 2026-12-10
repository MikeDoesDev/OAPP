import type {Progress} from '@/features/progress/api';

/**
 * Whether a member has met every requirement this semester (T34): each category with a requirement is met, and
 * Gladiator Dash is complete when the member has it. A category with nothing required doesn't block; a member with
 * nothing required at all isn't "all complete", since there was nothing to finish.
 */
export function allComplete(progress: Pick<Progress, 'categories' | 'gd'>): boolean {
  const required = Object.values(progress.categories).filter((s) => s.required > 0);
  if (required.length === 0 && !progress.gd) return false;
  return required.every((s) => s.earned >= s.required) && (!progress.gd || progress.gd.complete);
}
