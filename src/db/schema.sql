DROP TABLE IF EXISTS orders, seats, users;
DROP TYPE IF EXISTS seat_status;
CREATE TABLE users(
    id SERIAL PRIMARY KEY,
    email TEXT UNIQUE NOT NULL,
    password_hash TEXT NOT NULL,
    created_at TIMESTAMPTZ DEFAULT now()
);

CREATE TYPE seat_status AS ENUM('available','held','sold');
CREATE TABLE seats(
    id SERIAL PRIMARY KEY,
    status seat_status NOT NULL DEFAULT 'available',
    user_id INT REFERENCES users(id) ,
    hold_expires_at TIMESTAMPTZ 
);

CREATE TABLE orders(
    id SERIAL PRIMARY KEY,
    seat_id INT UNIQUE NOT NULL REFERENCES seats(id),
    user_id INT NOT NULL REFERENCES users(id),
    created_at TIMESTAMPTZ DEFAULT now()
);

INSERT INTO seats (status) SELECT 'available'::seat_status FROM generate_series(1,100);

