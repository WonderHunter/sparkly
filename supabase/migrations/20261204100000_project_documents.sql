-- =============================================================================
-- Documents joints aux textes (devlog, histoire) : PDF, bureautique, texte.
-- Pour rester dans l'offre gratuite de Supabase (1 Go en tout) : 5 Mo par fichier
-- (bucket) et 10 documents par projet (politique d'envoi). Les fichiers qui ne sont
-- plus cités par aucun texte sont supprimés à l'enregistrement suivant (côté serveur).
-- Chemin : <id du projet>/<uuid>/<nom du fichier>.
-- =============================================================================

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'project-documents', 'project-documents', true, 5242880,
  array[
    'application/pdf', 'text/plain', 'text/markdown', 'text/csv',
    'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.ms-excel', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'application/vnd.ms-powerpoint', 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    'application/vnd.oasis.opendocument.text', 'application/vnd.oasis.opendocument.spreadsheet',
    'application/vnd.oasis.opendocument.presentation'
  ]
)
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- Nombre de documents d'un projet (security definer : la RLS du stockage ne laisse rien lire).
create or replace function public.project_documents_count(p_folder text)
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select count(*)::int from storage.objects
  where bucket_id = 'project-documents' and (storage.foldername(name))[1] = p_folder;
$$;
revoke execute on function public.project_documents_count(text) from public, anon;
grant execute on function public.project_documents_count(text) to authenticated;

create policy "documents projet: envoi par les membres (10 par projet)" on storage.objects for insert to authenticated
  with check (
    bucket_id = 'project-documents'
    and public.can_edit_project_path((storage.foldername(name))[1])
    and public.project_documents_count((storage.foldername(name))[1]) < 10
  );
create policy "documents projet: suppression par les membres" on storage.objects for delete to authenticated
  using (bucket_id = 'project-documents' and public.can_edit_project_path((storage.foldername(name))[1]));

-- Liste des documents d'un projet, pour le nettoyage côté serveur (clé de service uniquement).
create or replace function public.project_document_objects(p_project uuid)
returns table (name text, created_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select o.name, o.created_at from storage.objects o
  where o.bucket_id = 'project-documents' and (storage.foldername(o.name))[1] = p_project::text;
$$;
revoke execute on function public.project_document_objects(uuid) from public, anon, authenticated;
grant execute on function public.project_document_objects(uuid) to service_role;
