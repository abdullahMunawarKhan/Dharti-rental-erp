-- ============================================================================
-- 010: DEMO SEED DATA (safe to run again: every insert skips rows that exist)
--
-- DEMO ONLY. Logins use the password / PIN below and are listed in the team docs.
-- Change these passwords (or delete the demo users) before the app is deployed publicly.
--
-- Logins (apps sign in with <phone>@dharti.app):
--   owner   9000000001  password demo1234
--   staff   9000000002  password demo1234
--   farmer  9000000201  PIN 123456   (Ramesh Patel, has a login for the mobile app demo)
--   farmer  9000000202  PIN 123456   (Sunita Bai)
--
-- Assumptions (not in the problem statement):
--   * 8 rotavators, one per tractor (the problem lists tractors, not rotavators).
--   * Village names are a demo list of places around Indore, 8 per cluster. Replace with
--     Dharti's real 40 villages when known. bigha_to_acre is left empty for staff to fill in.
-- ============================================================================

-- VILLAGES: 40, in 5 clusters (smart batching and travel time use the cluster) ----------
INSERT INTO villages (name, cluster) VALUES
    ('Sanwer', 'sanwer'), ('Mangliya', 'sanwer'), ('Dakachya', 'sanwer'), ('Shipra', 'sanwer'),
    ('Chandrawatiganj', 'sanwer'), ('Kadwali', 'sanwer'), ('Pipliya Kumar', 'sanwer'), ('Ajnod', 'sanwer'),
    ('Depalpur', 'depalpur'), ('Betma', 'depalpur'), ('Gautampura', 'depalpur'), ('Banedia', 'depalpur'),
    ('Dhannad', 'depalpur'), ('Bhawrasla', 'depalpur'), ('Hasalpur', 'depalpur'), ('Atahada', 'depalpur'),
    ('Mhow', 'mhow'), ('Manpur', 'mhow'), ('Simrol', 'mhow'), ('Choral', 'mhow'),
    ('Kodariya', 'mhow'), ('Harsola', 'mhow'), ('Badgonda', 'mhow'), ('Gawli Palasia', 'mhow'),
    ('Rau', 'rau'), ('Rangwasa', 'rau'), ('Pigdamber', 'rau'), ('Bijalpur', 'rau'),
    ('Umaria', 'rau'), ('Asrawad', 'rau'), ('Palda', 'rau'), ('Jamli', 'rau'),
    ('Hatod', 'hatod'), ('Kampel', 'hatod'), ('Khudel', 'hatod'), ('Tillor Khurd', 'hatod'),
    ('Bhagora', 'hatod'), ('Kanadiya', 'hatod'), ('Arandia', 'hatod'), ('Bicholi Mardana', 'hatod')
ON CONFLICT (name) DO NOTHING;

-- MACHINES: 8 tractors, 8 rotavators, 5 seed drills, 2 harvesters, 2 straw reapers -----
INSERT INTO machines (name, type, has_engine, engine_hours, next_service_hours)
SELECT 'Tractor #' || n, 'tractor', TRUE, 180 + n * 95, 250 * (FLOOR((180 + n * 95) / 250) + 1)
FROM generate_series(1, 8) n
ON CONFLICT (name) DO NOTHING;
INSERT INTO machines (name, type) SELECT 'Rotavator #' || n, 'rotavator' FROM generate_series(1, 8) n
ON CONFLICT (name) DO NOTHING;
INSERT INTO machines (name, type) SELECT 'Seed Drill #' || n, 'seed_drill' FROM generate_series(1, 5) n
ON CONFLICT (name) DO NOTHING;
INSERT INTO machines (name, type) SELECT 'Straw Reaper #' || n, 'straw_reaper' FROM generate_series(1, 2) n
ON CONFLICT (name) DO NOTHING;
-- Harvester #1 is 80 engine hours past its service (Fleet Health demo); #2 is healthy.
-- New harvester bought with a 40% subsidy (owner dashboard).
INSERT INTO machines (name, type, has_engine, engine_hours, next_service_hours, loan_emi_paise, subsidy_percent, subsidy_status) VALUES
    ('Harvester #1', 'harvester', TRUE, 1330, 1250, 1420000, 0, 'na'),
    ('Harvester #2', 'harvester', TRUE, 410, 500, 1420000, 40, 'pending')
ON CONFLICT (name) DO NOTHING;

-- OPERATORS: 10 fixed drivers (no login for now) -------------------------------
INSERT INTO operators (name, phone) VALUES
    ('Mohan Yadav', '9000000101'), ('Rajesh Chouhan', '9000000102'), ('Suresh Patidar', '9000000103'),
    ('Dinesh Malviya', '9000000104'), ('Kailash Verma', '9000000105'), ('Bharat Solanki', '9000000106'),
    ('Pawan Rathore', '9000000107'), ('Gopal Jat', '9000000108'), ('Ashok Parmar', '9000000109'),
    ('Vikram Sisodia', '9000000110')
ON CONFLICT (phone) DO NOTHING;

-- SMALL TOOLS: 6 battery sprayers, 4 water pumps --------------------------------
INSERT INTO tools (name, kind) SELECT 'Battery Sprayer #' || n, 'sprayer' FROM generate_series(1, 6) n
ON CONFLICT (name) DO NOTHING;
INSERT INTO tools (name, kind) SELECT 'Water Pump #' || n, 'pump' FROM generate_series(1, 4) n
ON CONFLICT (name) DO NOTHING;

-- SPARE PARTS: belt stock 0 for the Fleet Health demo ("a Rs 200 part halts a harvester") ---
INSERT INTO spare_parts (name, machine_type, stock, min_stock, unit_cost_paise) VALUES
    ('Harvester Belt', 'harvester', 0, 2, 20000),
    ('Harvester Sieve', 'harvester', 2, 1, 350000),
    ('Tractor Oil Filter', 'tractor', 4, 3, 45000),
    ('Tractor Engine Oil (5 L)', 'tractor', 6, 4, 160000),
    ('Rotavator Blade Set', 'rotavator', 1, 4, 120000),
    ('Seed Drill Tube', 'seed_drill', 5, 2, 15000)
ON CONFLICT (name) DO NOTHING;

-- LOGIN ACCOUNTS (Supabase Auth) + PROFILES -----------------------------------
-- Created in SQL so the demo works before the server's seed.py is moved to Supabase.
-- The server will create real farmer accounts through the Admin API (POST /auth/farmer-signup).
DO $$
DECLARE
    u RECORD;
    uid UUID;
BEGIN
    FOR u IN SELECT * FROM (VALUES
        ('9000000001', 'Dharti Owner', 'owner',  'demo1234'),
        ('9000000002', 'Dispatch Staff', 'staff', 'demo1234'),
        ('9000000201', 'Ramesh Patel', 'farmer', '123456'),
        ('9000000202', 'Sunita Bai', 'farmer', '123456')
    ) AS t(phone, name, role, password)
    LOOP
        SELECT id INTO uid FROM auth.users WHERE email = u.phone || '@dharti.app';
        IF uid IS NULL THEN
            uid := gen_random_uuid();
            INSERT INTO auth.users (
                instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
                raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
                confirmation_token, recovery_token, email_change_token_new, email_change)
            VALUES (
                '00000000-0000-0000-0000-000000000000', uid, 'authenticated', 'authenticated',
                u.phone || '@dharti.app', extensions.crypt(u.password, extensions.gen_salt('bf')), NOW(),
                '{"provider": "email", "providers": ["email"]}', jsonb_build_object('name', u.name),
                NOW(), NOW(), '', '', '', '');
            INSERT INTO auth.identities (provider_id, user_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
            VALUES (uid::text, uid, jsonb_build_object('sub', uid::text, 'email', u.phone || '@dharti.app', 'email_verified', true),
                    'email', NOW(), NOW(), NOW());
        END IF;
        INSERT INTO profiles (id, name, phone, role) VALUES (uid, u.name, u.phone, u.role)
        ON CONFLICT (id) DO NOTHING;
    END LOOP;
END $$;

-- FARMERS AND FIELDS ---------------------------------------------------------
INSERT INTO farmers (name, phone, village_id, profile_id, is_group_member, group_name)
SELECT f.name, f.phone, v.id, p.id, f.grp IS NOT NULL, f.grp
FROM (VALUES
    ('Ramesh Patel',   '9000000201', 'Sanwer',   NULL),
    ('Sunita Bai',     '9000000202', 'Mangliya', NULL),
    ('Harish Choudhary','9000000203', 'Betma',    'Betma Sarpanch Group'),
    ('Lakshmi Bai',    '9000000204', 'Betma',    'Betma Sarpanch Group'),
    ('Prakash Patidar','9000000205', 'Simrol',   NULL),
    ('Kamla Devi',     '9000000206', 'Hatod',    NULL)
) AS f(name, phone, village, grp)
JOIN villages v ON v.name = f.village
LEFT JOIN profiles p ON p.phone = f.phone AND p.role = 'farmer'
ON CONFLICT (phone) DO NOTHING;

INSERT INTO farmer_fields (farmer_id, label, village_id, area_acres, original_bigha, crop)
SELECT fa.id, x.label, fa.village_id, x.acres, x.bigha, x.crop
FROM (VALUES
    ('9000000201', 'Nadi wala khet', 3.50, 5.6, 'wheat'),
    ('9000000201', 'Sadak wala khet', 2.00, NULL, 'soybean'),
    ('9000000202', 'Ghar ke peeche', 1.50, NULL, 'wheat'),
    ('9000000203', 'Bada khet', 6.00, NULL, 'wheat'),
    ('9000000204', 'Kuan wala khet', 2.50, NULL, 'wheat'),
    ('9000000205', 'Pahadi khet', 4.00, NULL, 'soybean'),
    ('9000000206', 'Talab wala khet', 3.00, NULL, 'wheat')
) AS x(phone, label, acres, bigha, crop)
JOIN farmers fa ON fa.phone = x.phone
WHERE NOT EXISTS (SELECT 1 FROM farmer_fields ff WHERE ff.farmer_id = fa.id AND ff.label = x.label);

-- DEMO BOOKINGS --------------------------------------------------------------
-- Fleet Health demo: three farmers waiting on Harvester #1 over the next three days.
INSERT INTO bookings (farmer_id, field_id, service, source, village_id, preferred_date, machine_id, operator_id,
                      dispatch_at, scheduled_start, scheduled_end, estimated_acres, delivery_eta_mins, status, notes)
SELECT fa.id, ff.id, 'harvester', 'call', fa.village_id, (CURRENT_DATE + x.day),
       (SELECT id FROM machines WHERE name = 'Harvester #1'),
       (SELECT id FROM operators WHERE phone = x.op),
       (CURRENT_DATE + x.day + TIME '07:00') AT TIME ZONE 'Asia/Kolkata',
       (CURRENT_DATE + x.day + TIME '07:30') AT TIME ZONE 'Asia/Kolkata',
       (CURRENT_DATE + x.day + TIME '11:30') AT TIME ZONE 'Asia/Kolkata',
       ff.area_acres, 30, 'confirmed', 'seed-demo: waiting on Harvester #1'
FROM (VALUES ('9000000203', 1, '9000000101'), ('9000000204', 2, '9000000101'), ('9000000206', 3, '9000000102'))
     AS x(phone, day, op)
JOIN farmers fa ON fa.phone = x.phone
JOIN LATERAL (SELECT id, area_acres FROM farmer_fields WHERE farmer_id = fa.id ORDER BY id LIMIT 1) ff ON TRUE
WHERE NOT EXISTS (SELECT 1 FROM bookings b WHERE b.notes = 'seed-demo: waiting on Harvester #1' AND b.farmer_id = fa.id);

-- Bookings queue demo: two drafts, one from a phone call and one from the farmer app.
INSERT INTO bookings (farmer_id, service, source, village_id, preferred_date, details, status, notes)
SELECT fa.id, x.service, x.source, fa.village_id, CURRENT_DATE + 2, x.details::jsonb, 'draft', 'seed-demo: draft'
FROM (VALUES
    ('9000000201', 'rotavator', 'call', '{"village": "Sanwer", "field_size": "5.6 bigha", "crop": "wheat", "notes": "subah jaldi aana"}'),
    ('9000000205', 'seed_drill', 'app', '{"crop": "soybean"}')
) AS x(phone, service, source, details)
JOIN farmers fa ON fa.phone = x.phone
WHERE NOT EXISTS (SELECT 1 FROM bookings b WHERE b.notes = 'seed-demo: draft' AND b.farmer_id = fa.id);

-- ADVISORY: one weather notice for the Sanwer cluster -------------------------------
INSERT INTO advisories (cluster, source, title, text_hi, text_en, valid_until)
SELECT 'sanwer', 'weather', 'Light rain expected',
       'अगले 2 दिन हल्की बारिश की संभावना। गेहूँ में सिंचाई टालें।',
       'Light rain likely for the next 2 days. Postpone irrigating wheat.',
       NOW() + INTERVAL '2 days'
WHERE NOT EXISTS (SELECT 1 FROM advisories WHERE title = 'Light rain expected');
