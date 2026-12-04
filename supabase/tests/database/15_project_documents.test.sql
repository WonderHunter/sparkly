-- Documents joints : l'équipe du projet seulement, 10 documents par projet, 5 Mo par fichier.
begin;
create extension if not exists pgtap with schema extensions;
select plan(6);

create or replace function pg_temp.login(p_user uuid) returns void language plpgsql as $$
begin
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
end;
$$;

select is((select file_size_limit from storage.buckets where id = 'project-documents'), 5242880::bigint, '5 Mo par fichier');
select ok(not exists (select 1 from storage.buckets b, unnest(b.allowed_mime_types) m
  where b.id = 'project-documents' and (m like '%html%' or m like '%svg%')),
  'pas de HTML (ni de SVG) dans les documents');

-- Alice (0002) est cheffe de Neon Pusher (1001) ; Dylan (0005) n'en fait pas partie.
select pg_temp.login('00000000-0000-4000-a000-000000000005');
select throws_ok($$ insert into storage.objects (bucket_id, name) values ('project-documents', '10000000-0000-4000-a000-000000000001/x/intrus.pdf') $$,
  '42501', null, 'une personne hors de l''équipe ne dépose rien');

select pg_temp.login('00000000-0000-4000-a000-000000000002');
select lives_ok($$ insert into storage.objects (bucket_id, name)
  select 'project-documents', '10000000-0000-4000-a000-000000000001/' || g || '/doc.pdf' from generate_series(1, 9) g $$,
  'l''équipe dépose des documents');
select lives_ok($$ insert into storage.objects (bucket_id, name) values ('project-documents', '10000000-0000-4000-a000-000000000001/10/doc.pdf') $$,
  'jusqu''à 10');
select throws_ok($$ insert into storage.objects (bucket_id, name) values ('project-documents', '10000000-0000-4000-a000-000000000001/11/doc.pdf') $$,
  '42501', null, 'pas un onzième');

select * from finish();
rollback;
