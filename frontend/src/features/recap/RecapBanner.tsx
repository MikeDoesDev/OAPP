import {ChevronRight, Sparkles} from 'lucide-react';
import {useSession} from '@/app/session';
import {recapIsOpen} from '@/features/recap/api';
import {Link} from '@/lib/router';

/** On My progress from two weeks before the semester ends, and after: a way into the member's recap. */
export function RecapBanner() {
  const {semester, semesters} = useSession();
  const current = semesters.find((s) => s.id === semester);
  if (!current || !recapIsOpen(current)) return null;
  return (
    <Link className="recap-banner" to="/recap">
      <span className="recap-banner-icon" aria-hidden="true">
        <Sparkles size={20} />
      </span>
      <span className="recap-banner-text">
        <strong>Your {current.name} recap is ready</strong>
        <span>Your semester in a few cards, and one to share.</span>
      </span>
      <ChevronRight size={20} aria-hidden="true" />
    </Link>
  );
}
