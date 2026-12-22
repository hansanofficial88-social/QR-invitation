-- Seed lokal M1. DATA CONTOH, bukan data asli.
-- 1 acara contoh + 2 akun panitia contoh (login lewat kode OTP email;
-- email lokal bisa dibaca di Mailpit http://127.0.0.1:55424).

insert into events (id, name, event_date, venue, card_text)
values ('00000000-0000-4000-8000-00000000e001', '[CONTOH] Grand Opening', current_date + 14,
        'Lokasi contoh', 'Tunjukkan QR ini di pintu masuk.')
on conflict (id) do nothing;

do $$
declare
  u record;
begin
  for u in
    select * from (values
      ('00000000-0000-4000-8000-0000000000a1'::uuid, 'admin@contoh.test', 'admin', 'Admin Contoh'),
      ('00000000-0000-4000-8000-0000000000b1'::uuid, 'panitia@contoh.test', 'panitia', 'Panitia Contoh')
    ) as t(id, email, role, display_name)
  loop
    insert into auth.users (
      instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
      raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
      confirmation_token, email_change, email_change_token_new, recovery_token
    ) values (
      '00000000-0000-0000-0000-000000000000', u.id, 'authenticated', 'authenticated', u.email, '', now(),
      '{"provider":"email","providers":["email"]}', jsonb_build_object('name', u.display_name), now(), now(),
      '', '', '', ''
    ) on conflict (id) do nothing;

    insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
    values (gen_random_uuid(), u.id, u.id::text,
            jsonb_build_object('sub', u.id::text, 'email', u.email, 'email_verified', true),
            'email', now(), now(), now())
    on conflict do nothing;

    insert into public.staff (user_id, role, display_name)
    values (u.id, u.role, u.display_name)
    on conflict (user_id) do update set role = excluded.role, display_name = excluded.display_name;
  end loop;
end $$;
