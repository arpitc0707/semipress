-- Images stored next to a post are uploaded here by `semi publish` and served
-- straight to readers, like the diagrams and site-assets buckets.
insert into storage.buckets (id, name, public)
values ('post-images', 'post-images', true)
on conflict (id) do nothing;
