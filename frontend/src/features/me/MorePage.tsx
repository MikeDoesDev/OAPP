import {Bell, BookOpen, MessageSquare, Vote} from 'lucide-react';
import {PageHeader} from '@/components/kit';
import {Link} from '@/lib/router';

export function MorePage() {
  return (
    <>
      <PageHeader title="Resources" description="Documents, the bulletin, polls and your updates." back={{to: '/me', label: 'Me'}} />
      <nav className="panel quick-links" aria-label="Resources">
        <Link to="/more/docs">
          <BookOpen aria-hidden="true" />
          <span>
            <strong>Documents</strong>
            <span className="muted small">Constitution, forms and useful links</span>
          </span>
        </Link>
        <Link to="/more/bulletin">
          <MessageSquare aria-hidden="true" />
          <span>
            <strong>Bulletin</strong>
            <span className="muted small">Announcements, replies, and updates</span>
          </span>
        </Link>
        <Link to="/more/polls">
          <Vote aria-hidden="true" />
          <span>
            <strong>Polls</strong>
            <span className="muted small">Have your say in organization decisions</span>
          </span>
        </Link>
        <Link to="/notifications">
          <Bell aria-hidden="true" />
          <span>
            <strong>Notifications</strong>
            <span className="muted small">Your requests and upcoming events</span>
          </span>
        </Link>
      </nav>
    </>
  );
}
