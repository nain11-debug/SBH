\getenv auth_password AUTH_DATABASE_PASSWORD
\getenv booking_password BOOKING_DATABASE_PASSWORD
\getenv availability_password AVAILABILITY_DATABASE_PASSWORD
\getenv partner_password PARTNER_DATABASE_PASSWORD

CREATE ROLE auth_service LOGIN PASSWORD :'auth_password';
CREATE ROLE booking_service LOGIN PASSWORD :'booking_password';
CREATE ROLE availability_service LOGIN PASSWORD :'availability_password';
CREATE ROLE partner_service LOGIN PASSWORD :'partner_password';

CREATE DATABASE auth_service OWNER auth_service;
CREATE DATABASE booking_service OWNER booking_service;
CREATE DATABASE availability_service OWNER availability_service;
CREATE DATABASE partner_service OWNER partner_service;
