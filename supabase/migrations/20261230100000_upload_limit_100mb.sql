-- PRINTORA 3.5.5: raise the private document bucket limit without changing stored objects.
update storage.buckets
set file_size_limit = 104857600,
    allowed_mime_types = array['application/pdf','image/jpeg','image/png']
where id = 'print-documents';

-- Existing order_files constraint must also permit 100 MiB objects.
alter table public.order_files drop constraint if exists order_files_size_bytes_check;
alter table public.order_files add constraint order_files_size_bytes_check
  check (size_bytes > 0 and size_bytes <= 104857600);
