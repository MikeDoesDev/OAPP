# Bulletin, polls and documents

Open **Me → More from One Army**, or **More** in the desktop sidebar. Keeping these secondary workflows in More preserves the existing phone tabs and direct access to Group. All application content requires active roster membership.

## Bulletin
Officers create/edit/pin posts. Members mark posts read, react, and reply. A member can remove their own reply; officers can moderate replies and remove posts. Removals require a reason and create audit records. Posts and replies are paged in groups of 20. Edits make posts unread again. Content is rendered as plain text, never executable HTML.

## Polls
Officers publish a question, 2–10 options, opening/closing times, and result-visibility rules. Each member gets one final vote, enforced by a database key and the server time window. Published rules cannot be edited. Results may stay hidden until close, including from officers.

Anonymous results omit identities from the API and interface; database administrators can still associate votes with member IDs, which enforce uniqueness. Named results list voters only when results are visible. No individual vote audit exposes anonymous choices.

Amendment votes use Yes/No and an explicit threshold (default from Settings). The displayed outcome is Yes votes divided by votes cast; zero votes produces no outcome. This is a tally tool, not a decision about the organization's quorum or constitutional process. Confirm those rules before using it for an official amendment.

## Document library
Officers manage titled, categorized links; members search title/category. Only complete HTTP(S) links without embedded credentials are accepted. Links open in a separate tab. Files stay with their existing provider, whose sharing permissions still apply; no uploads or new storage service are introduced.

The communication migration is additive. Service and controller tests cover permission boundaries, voting timing/uniqueness, anonymous/hidden results, moderation, URL validation, and transactional audit rollback. Browser tests cover publishing, reactions/replies, voting, and document editing.
