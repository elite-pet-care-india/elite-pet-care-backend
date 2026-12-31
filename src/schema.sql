@'
CREATE TABLE IF NOT EXISTS users (
  id SERIAL PRIMARY KEY, google_id TEXT UNIQUE NOT NULL, email TEXT NOT NULL,
  name TEXT, phone TEXT, created_at TIMESTAMPTZ DEFAULT now());

CREATE TABLE IF NOT EXISTS services (
  key TEXT PRIMARY KEY, name TEXT NOT NULL, price NUMERIC(10,2),
  packages JSONB NOT NULL DEFAULT '[]', slots TEXT[] NOT NULL DEFAULT '{}',
  closed TEXT[] NOT NULL DEFAULT '{}', capacity INT NOT NULL);

CREATE TABLE IF NOT EXISTS bookings (
  id SERIAL PRIMARY KEY, ref TEXT UNIQUE NOT NULL, user_id INT NOT NULL REFERENCES users(id),
  service TEXT NOT NULL REFERENCES services(key), package TEXT, date TEXT NOT NULL, time TEXT NOT NULL,
  end_date TEXT, end_time TEXT, details JSONB NOT NULL, total NUMERIC(10,2),
  status TEXT NOT NULL DEFAULT 'Pending' CHECK (status IN ('Pending','Confirmed','Cancelled','Completed')),
  starts_at TIMESTAMPTZ NOT NULL, ends_at TIMESTAMPTZ NOT NULL, created_at TIMESTAMPTZ DEFAULT now());

INSERT INTO services (key,name,capacity,packages,slots) VALUES
 ('grooming','Pet Grooming',1,'[]','{10:00,11:00,12:00,13:00,14:00,15:00,16:00,17:00}'),
 ('boarding','Pet Boarding',5,'[]','{10:00,11:00,12:00,13:00,14:00,15:00,16:00,17:00}'),
 ('birthday','Birthday Celebrations',1,'[{"name":"Mini Paw Party","price":1499,"hours":1,"members":5},{"name":"Premium Paw Celebration","price":1999,"hours":1,"members":8},{"name":"Royal Paw Celebration","price":2699,"hours":1,"members":10}]','{10:00,11:00,12:00,13:00,14:00,15:00,16:00,17:00}'),
 ('training','Dog Training',4,'[]','{07:00}'),
 ('playtime','Dog Playtime',8,'[{"name":"Paw Play","price":299,"hours":1},{"name":"Happy Paws","price":499,"hours":2},{"name":"Ultimate Paws","price":799,"hours":3}]','{10:00,11:00,12:00,13:00,14:00,15:00,16:00,17:00}')
ON CONFLICT (key) DO NOTHING;
'@ | Set-Content -Encoding ascii src\models\schema.sql