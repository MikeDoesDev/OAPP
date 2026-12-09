import {Bell, BookOpen, MessageSquare, Receipt, UserCog, Vote} from 'lucide-react';
import {useSession} from '@/app/session';
import {Card, PageHeader, Row} from '@/components/kit';
import {useOfficerWaiting} from '@/features/officer/waiting';

/** The More tab (spec decision 23): Officer Portal first for officers, then resources and notifications. */
export function MorePage() {
  const {isOfficer, semester} = useSession();
  const waiting = useOfficerWaiting(semester || null, isOfficer).count;
  return (
    <>
      <PageHeader title="More" description="Officer tools, documents, reimbursements, the bulletin, polls and your updates." />
      <Card as="nav" aria-label="More">
        <ul className="card-rows">
          {isOfficer && (
            <Row
              to="/officer"
              icon={UserCog}
              title="Officer Portal"
              detail={waiting > 0 ? `${waiting} ${waiting === 1 ? 'decision' : 'decisions'} waiting` : 'Events, requests, members and settings'}
              trailing={
                waiting > 0 && (
                  <span className="count" aria-hidden="true">
                    {waiting}
                  </span>
                )
              }
            />
          )}
          <Row to="/more/docs" icon={BookOpen} title="Documents" detail="Constitution, forms and useful links" />
          <Row to="/more/reimbursements" icon={Receipt} title="Reimbursements" detail="Get paid back for something you bought" />
          <Row to="/more/bulletin" icon={MessageSquare} title="Bulletin" detail="Announcements, replies, and updates" />
          <Row to="/more/polls" icon={Vote} title="Polls" detail="Have your say in organization decisions" />
          <Row to="/notifications" icon={Bell} title="Notifications" detail="Your requests and upcoming events" />
        </ul>
      </Card>
    </>
  );
}
