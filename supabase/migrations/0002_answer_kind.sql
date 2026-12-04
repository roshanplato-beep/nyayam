-- Where each answer came from: the verified dataset (cited), the model's general knowledge
-- (labelled "verify"), small talk, or "not sure".
alter table public.answers
  add column answer_kind text not null default 'dataset'
  check (answer_kind in ('dataset', 'general', 'chat', 'unknown'));
update public.answers set answer_kind = 'unknown' where not_sure;
