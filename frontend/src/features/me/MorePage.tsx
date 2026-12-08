import {Bell, BookOpen, ChevronRight, MessageSquare, Receipt, UserCog, Vote} from 'lucide-react';
import {useSession} from '@/app/session';
import {PageHeader} from '@/components/kit';
import {useOfficerWaiting} from '@/features/officer/waiting';
import {Link} from '@/lib/router';

/** The More tab (spec decision 23): Officer Portal first for officers, then resources and notifications. */
export function MorePage() {
  const {isOfficer, semester} = useSession();
  const waiting = useOfficerWaiting(semester || null, isOfficer).count;
  return (
    <>
      <PageHeader title="More" description="Officer tools, documents, reimbursements, the bulletin, polls and your updates." />
      <nav className="panel quick-links" aria-label="More">
        {isOfficer && (
          <Link to="/officer">
            <UserCog aria-hidden="true" />
            <span>
              <strong>Officer Portal</strong>
              <span className="muted small">
                {waiting > 0 ? `${waiting} ${waiting === 1 ? 'decision' : 'decisions'} waiting` : 'Events, requests, members and settings'}
              </span>
            </span>
            {waiting > 0 && (
              <span className="count" aria-hidden="true">
                {waiting}
              </span>
            )}
            <ChevronRight size={18} aria-hidden="true" />
          </Link>
        )}
        <Link to="/more/docs">
          <BookOpen aria-hidden="true" />
          <span>
            <strong>Documents</strong>
            <span className="muted small">Constitution, forms and useful links</span>
          </span>
          <ChevronRight size={18} aria-hidden="true" />
        </Link>
        <Link to="/more/reimbursements">
          <Receipt aria-hidden="true" />
          <span>
            <strong>Reimbursements</strong>
            <span className="muted small">Get paid back for something you bought</span>
          </span>
          <ChevronRight size={18} aria-hidden="true" />
        </Link>
        <Link to="/more/bulletin">
          <MessageSquare aria-hidden="true" />
          <span>
            <strong>Bulletin</strong>
            <span className="muted small">Announcements, replies, and updates</span>
          </span>
          <ChevronRight size={18} aria-hidden="true" />
        </Link>
        <Link to="/more/polls">
          <Vote aria-hidden="true" />
          <span>
            <strong>Polls</strong>
            <span className="muted small">Have your say in organization decisions</span>
          </span>
          <ChevronRight size={18} aria-hidden="true" />
        </Link>
        <Link to="/notifications">
          <Bell aria-hidden="true" />
          <span>
            <strong>Notifications</strong>
            <span className="muted small">Your requests and upcoming events</span>
          </span>
          <ChevronRight size={18} aria-hidden="true" />
        </Link>
      </nav>
    </>
  );
}
