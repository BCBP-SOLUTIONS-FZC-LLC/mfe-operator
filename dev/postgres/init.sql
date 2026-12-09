-- One database per IAM service, in one local Postgres. The postgres image creates `provisioner` from POSTGRES_DB.
CREATE DATABASE orgmembership;
CREATE DATABASE catalog;
