import {useEffect} from 'react';
import {ChevronLeft} from 'lucide-react';
import {ThemeToggle} from '@/app/ThemeToggle';
import {Link} from '@/lib/router';

/**
 * The public privacy notice at /privacy (delivery plan T4). Anyone can read it without signing in: Google's reviewers
 * and new members open it before they have an account. It is static text and makes no API call.
 *
 * Every statement here is a fact in the code (server, database or settings). If the code changes what is stored,
 * who sees it or how long it is kept, change this page in the same pull request and update LAST_UPDATED.
 */

/** Shown at the top of the page. Change it whenever the text changes. */
export const LAST_UPDATED = 'December 31, 2026';

/**
 * Who to ask for a correction or deletion: a role address, so the page doesn't go stale when officers change.
 * Set to null to fall back to "ask any officer".
 */
const PRIVACY_CONTACT: {name: string; email: string} | null = {
  name: 'the One Army President',
  email: 'onearmy.president@gmail.com',
};

const SECTIONS = [
  {id: 'what-we-store', title: 'What the app stores'},
  {id: 'who-sees-what', title: 'Who can see what'},
  {id: 'how-long', title: 'How long it is kept'},
  {id: 'never', title: 'What we never do'},
  {id: 'hosting', title: 'Where it is hosted'},
  {id: 'corrections', title: 'Corrections and deletion'},
] as const;

export function PrivacyPage() {
  // The page loads on demand, after the browser's own jump to #section; repeat it so shared section links work.
  useEffect(() => {
    const id = decodeURIComponent(window.location.hash.slice(1));
    if (id) document.getElementById(id)?.scrollIntoView();
  }, []);
  return (
    <div className="legal">
      <header className="legal-bar">
        <Link className="legal-back" to="/">
          <ChevronLeft size={18} aria-hidden="true" />
          One Army Points
        </Link>
        <ThemeToggle />
      </header>
      <main className="legal-body">
        <article className="legal-card" aria-labelledby="privacy-title">
          <p className="eyebrow">One Army · Texas Aggie Men United</p>
          <h1 id="privacy-title">Privacy notice</h1>
          <p className="muted">
            Last updated <time dateTime="2026-12-31">{LAST_UPDATED}</time>
          </p>
          <p>
            One Army Points is the app One Army uses for check-in, points, groups and the member directory. This page
            says what the app keeps about you, who can see it, how long it stays, and how to get it fixed or removed.
            It is written from what the app actually does, not from a template.
          </p>

          <nav className="legal-contents" aria-label="On this page">
            <h2 className="legal-contents-title">On this page</h2>
            <ul>
              {SECTIONS.map((s) => (
                <li key={s.id}>
                  <a href={'#' + s.id}>{s.title}</a>
                </li>
              ))}
            </ul>
          </nav>

          <section aria-labelledby="what-we-store">
            <h2 id="what-we-store">What the app stores</h2>
            <ul>
              <li>
                <strong>From Google, when you sign in:</strong> your name, your email address and your Google account ID.
                That's how the app matches you to the roster. It doesn't get your Google password, it doesn't keep your
                Google profile picture, and it doesn't read anything else in your Google account.
              </li>
              <li>
                <strong>Roster details:</strong> your name, sign-in email, whether you're a member, officer or alumnus,
                whether your membership is active, and any officer position you hold.
              </li>
              <li>
                <strong>Attendance and points:</strong> each check-in, points officers add or correct, Gladiator Dash
                activities, and your semester progress.
              </li>
              <li>
                <strong>Requests:</strong> point requests, excused-absence requests, Gladiator Dash requests and
                reimbursement requests, with the notes you write and the officer's decision.
              </li>
              <li>
                <strong>Photos you upload:</strong> your profile photo, proof photos on point requests, goal and challenge
                photos, and reimbursement receipts. The server saves each one as a new image, so the location (GPS),
                camera details and other hidden data in the original are removed before anything is stored.
              </li>
              <li>
                <strong>Your profile:</strong> preferred name, pronouns, status, bio, a profile color, CC class, major,
                graduation, birthday (month and day only), phone, contact emails and social media handles. Every one of
                these is optional.
              </li>
              <li>
                <strong>Work details</strong> (mostly for alumni): employer, job title, industry, city, a contact email,
                and whether you're open to mentoring or career questions. Also optional.
              </li>
              <li>
                <strong>Reimbursements:</strong> what you're asking to be paid back for, and the Venmo username or Zelle
                phone or email you want to be paid with.
              </li>
              <li>
                <strong>Group activity:</strong> your goals (with their week, what you ticked and when, their color and
                emoji, and whether your group sees them) and updates, group posts, cheers and reactions, bulletin replies and poll votes. In
                an anonymous poll, the app never shows anyone who chose what. When you report a group post: who
                reported it, your reason, and what officers decided.
              </li>
              <li>
                <strong>Accountability buddies</strong> (only once officers switch them on): who invited whom, whether
                the other accepted, when it ended, and the check-in messages you send each other.
              </li>
              <li>
                <strong>Notifications:</strong> the kinds you turned off, which ones already went to your phone or Slack
                (so none is sent twice), and the push address of each device you turned phone notifications on for. If
                you connect Slack, your Slack user ID in the One Army workspace, found by your sign-in email, and when you
                connected. Disconnecting deletes it.
              </li>
              <li>
                <strong>Sign-in and records:</strong> your sign-in session, and a log of officer actions (who changed
                what, and when) so mistakes can be traced and fixed.
              </li>
            </ul>
            <p>
              The app never asks for your location: the browser's location permission is switched off for the whole
              site. Cookies are used only to keep you signed in and to protect forms. A few display choices, such as
              light or dark mode, are saved in your own browser and never sent anywhere.
            </p>
            <p>
              Your name and member ID are also kept in your own browser, so a check-in can be saved when you have no
              signal. They are deleted when you sign out, and never kept if you unticked “Keep me signed in”. A check-in
              saved this way, with the event password if you typed one, stays in your browser until it is sent, for 12
              hours at most.
            </p>
          </section>

          <section aria-labelledby="who-sees-what">
            <h2 id="who-sees-what">Who can see what</h2>
            <p>Nothing in the app is public. Everything below needs a signed-in member account.</p>
            <ul>
              <li>
                <strong>Your profile</strong> (photo, name, pronouns, status, bio, profile color, CC class, major,
                graduation, birthday and socials) is visible to signed-in members and alumni. So are badges the app adds
                from its records: your officer positions, your group this semester, and "Member since" (the first
                semester you were in a group).
              </li>
              <li>
                <strong>Your email, phone and Venmo or Zelle</strong> show on your profile only to you, unless you share
                them. In Me, Settings, Privacy you choose each one; they're all off until you turn them on. What you share
                is seen by signed-in members and alumni, under Contact on your profile. Your email means your contact
                emails, or your sign-in email if you haven't added any. Officers also see your sign-in email in their
                tools (the roster, member lists and request queues), so they can match you to the roster.
              </li>
              <li>
                <strong>Attendance and points</strong> are seen by you and by officers. Your group sees each other's
                category totals only if officers turn that setting on (it's off unless they do), and never individual
                events. There are no member rankings.
              </li>
              <li>
                <strong>Your accountability buddy</strong>, if officers switch buddies on and you and another member both
                agree, sees your points in each category against the requirement, your pace, your attendance rate this
                semester and your next events in the categories you still need. Nothing else: never your requests,
                absences, photos or which events you went to. Only the two of you see each other, there's no list or
                ranking, and either of you can end it at any time. Alumni can't take part.
              </li>
              <li>
                <strong>Proof photos</strong> on point requests are seen only by you and officers, never other members.
              </li>
              <li>
                <strong>Your goals</strong>, with their progress, notes, photos and the comments on them, are seen by
                your group, unless you set a goal to <strong>Only me</strong>: then only you see it, and it's left out
                of everything your group sees, counts included. Switching it back shows it again; nothing is deleted.
                Officers see your goals only if they're in your group. Teammates can open your week from the top of
                Group: this week's shared goals with what you ticked, and your latest update, never your Only me goals
                or your points. Your past weeks, and goals from before goals were weekly, are listed for you only; what
                you logged on a shared goal stays in your group's Activity.
              </li>
              <li>
                <strong>Your challenge entries</strong>, with their notes and photos, and whether you've marked a
                challenge done, are seen by your group. Leadership Officers see entries when they review them, but not
                the photos. Other groups see only your group's numbers, never your name.
              </li>
              <li>
                <strong>Group posts</strong> are seen by your group. If a member reports a post, officers whose position
                reviews posts see that post, who wrote it, its group and semester, and the reports (who reported it and
                why). Nobody in the group sees who reported a post, or that it was reported. Officers see nothing else
                from any group, and an officer who removes a post leaves "Removed by an officer" in its place.
              </li>
              <li>
                <strong>Reimbursements, receipts and payout handles</strong> are seen only by you and the officers who
                handle finance. Sharing your Venmo or Zelle shares only your saved method, never your requests.
              </li>
              <li>
                <strong>Officers</strong> see what their position needs. Each position (President, Treasurer and so on)
                turns on specific tools, and the server checks the position on every request, not just the screen.
              </li>
              <li>
                <strong>Downloads:</strong> officers can download attendance, points and reimbursement records as
                spreadsheets for the organization's records. Each download is recorded.
              </li>
              <li>
                <strong>Alumni</strong> can use the directory and alumni map and keep their own profile up to date. They
                never see points, attendance, pace, requests or rankings, their own or anyone else's. An alumnus's work
                contact email is shown to members and alumni unless they hide it.
              </li>
            </ul>
          </section>

          <section aria-labelledby="how-long">
            <h2 id="how-long">How long it is kept</h2>
            <ul>
              <li>
                <strong>Records stay</strong> while the app is in use, so your history from past semesters is still there
                when you need it.
              </li>
              <li>
                <strong>Photos:</strong> officers can set the app to delete proof photos and challenge photos a set number
                of days after a semester ends. The requests and points themselves stay. Profile photos and goal photos
                aren't affected by that setting, and you can remove your profile photo yourself at any time.
              </li>
              <li>
                <strong>Receipts and payout details:</strong> officers can set the app to delete reimbursement receipts
                and the Venmo or Zelle details copied onto a request a set number of days after the reimbursement is
                finished. The request and its amount stay.
              </li>
              <li>
                <strong>Deactivated members:</strong> when officers deactivate a membership, that person can no longer
                use the app as a member and their calendar link stops working. Their past records are kept, not deleted.
              </li>
              <li>
                <strong>Calendar link:</strong> if you subscribe to your calendar, the app stores only a scrambled
                fingerprint of the private link, not the link itself. You can replace it or turn it off in Me at any
                time.
              </li>
              <li>
                <strong>Sign-in:</strong> you're signed out after a stretch without activity. If you chose “Keep me
                signed in”, that lasts for a set number of days from the last time you used the app.
              </li>
            </ul>
          </section>

          <section aria-labelledby="never">
            <h2 id="never">What we never do</h2>
            <ul>
              <li>We don't sell your information or share it with advertisers.</li>
              <li>There are no ads.</li>
              <li>
                There are no tracking scripts, no third-party analytics and no social media pixels. The site tells your
                browser to run only the app's own code, and its fonts and icons come from the app itself.
              </li>
              <li>We don't post anything to your Google account or anywhere else on your behalf.</li>
            </ul>
          </section>

          <section aria-labelledby="hosting">
            <h2 id="hosting">Where it is hosted</h2>
            <ul>
              <li>
                <strong>Render</strong> runs the app, in its Ohio (United States) region.
              </li>
              <li>
                <strong>Supabase</strong> holds the database, including uploaded photos, in its East US (Ohio) region.
              </li>
              <li>
                <strong>Google</strong> handles sign-in.
              </li>
              <li>
                <strong>Slack</strong>, only if you connect it in Me, delivers your direct messages: each message's title,
                its short line and a link to the app leave the app for Slack.
              </li>
              <li>
                <strong>Slack</strong> also gets the organization's announcements when officers turn them on: new bulletin
                posts, new polls and event details (name, time, place) are posted to the organization's Slack channel.
                Never group posts, requests, points or anything about you.
              </li>
            </ul>
            <p>
              Connections to the app are encrypted (HTTPS). The app's source code is public on GitHub, but no member data
              is ever stored there. Backups of the database are kept privately, off GitHub, for 90 days.
            </p>
          </section>

          <section aria-labelledby="corrections">
            <h2 id="corrections">Corrections and deletion</h2>
            <ul>
              <li>
                <strong>Your profile and work details:</strong> change or clear them yourself in Me → Edit profile.
              </li>
              <li>
                <strong>Roster details, attendance or points:</strong> ask an officer to correct them. Every correction is
                recorded.
              </li>
              <li>
                <strong>To have your information deleted</strong>, or to ask what the app holds about you,{' '}
                {PRIVACY_CONTACT ? (
                  <>
                    contact {PRIVACY_CONTACT.name} at <a href={'mailto:' + PRIVACY_CONTACT.email}>{PRIVACY_CONTACT.email}</a>.
                  </>
                ) : (
                  <>ask any officer.</>
                )}{' '}
                You'll get an answer within 30 days.
              </li>
              <li>
                <strong>What deletion removes:</strong> your profile and its photo, your work details, the photos you
                uploaded, and your Venmo or Zelle payout details.
              </li>
              <li>
                <strong>What stays:</strong> your attendance and points history and the log of officer actions. These are
                the club's records of what happened, so your name stays on them. Backups taken before the deletion are
                removed as they reach 90 days.
              </li>
            </ul>
            <p>If this notice changes, the date at the top changes with it.</p>
          </section>
        </article>
      </main>
    </div>
  );
}
