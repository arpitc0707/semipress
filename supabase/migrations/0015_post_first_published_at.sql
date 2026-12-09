-- 0015_post_first_published_at.sql
-- published_at becomes the date the site shows (and orders by): the post's
-- publish_at from its frontmatter when set, otherwise when it was first
-- published. first_published_at keeps that real moment, so clearing
-- publish_at brings it back. Existing rows have no override yet, so their
-- published_at is the real moment. Apply before running a `semi publish`
-- that writes it.
alter table post add column first_published_at timestamptz;
update post set first_published_at = published_at;
