import {Bell, BookOpen, Contact, MessageSquare, Vote} from 'lucide-react';
import {PageHeader} from '@/components/kit';
import {Link} from '@/lib/router';

export function MorePage() {
  return (
    <>
      <PageHeader title="More" description="Stay connected with One Army." back={{to: '/me', label: 'Me'}} />
      <nav className="panel quick-links" aria-label="Community and resources">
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
        <Link to="/more/docs">
          <BookOpen aria-hidden="true" />
          <span>
            <strong>Documents</strong>
            <span className="muted small">Constitution, slides, and useful links</span>
          </span>
        </Link>
        <Link to="/notifications">
          <Bell aria-hidden="true" />
          <span>
            <strong>Notifications</strong>
            <span className="muted small">Your requests and upcoming events</span>
          </span>
        </Link>
        <Link to="/members">
          <Contact aria-hidden="true" />
          <span>
            <strong>Member directory</strong>
            <span className="muted small">Find and connect with members</span>
          </span>
        </Link>
      </nav>
    </>
  );
}
