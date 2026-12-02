#!/bin/bash
set -e

# Se ejecuta una sola vez durante la inicialización del volumen MariaDB.
# Las contraseñas proceden del entorno de Docker Compose (.env).
: "${AUTH_DB_PASSWORD:?Falta AUTH_DB_PASSWORD}"
: "${INVENTORY_DB_PASSWORD:?Falta INVENTORY_DB_PASSWORD}"
: "${OPERATIONS_DB_PASSWORD:?Falta OPERATIONS_DB_PASSWORD}"

mariadb --protocol=socket -uroot -p"${MARIADB_ROOT_PASSWORD}" <<SQL
CREATE DATABASE IF NOT EXISTS db_auth CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE DATABASE IF NOT EXISTS db_inventory CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE DATABASE IF NOT EXISTS db_operations CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE USER IF NOT EXISTS 'auth_user'@'%' IDENTIFIED BY '${AUTH_DB_PASSWORD}';
ALTER USER 'auth_user'@'%' IDENTIFIED BY '${AUTH_DB_PASSWORD}';
GRANT ALL PRIVILEGES ON db_auth.* TO 'auth_user'@'%';

CREATE USER IF NOT EXISTS 'inventory_user'@'%' IDENTIFIED BY '${INVENTORY_DB_PASSWORD}';
ALTER USER 'inventory_user'@'%' IDENTIFIED BY '${INVENTORY_DB_PASSWORD}';
GRANT ALL PRIVILEGES ON db_inventory.* TO 'inventory_user'@'%';

CREATE USER IF NOT EXISTS 'operations_user'@'%' IDENTIFIED BY '${OPERATIONS_DB_PASSWORD}';
ALTER USER 'operations_user'@'%' IDENTIFIED BY '${OPERATIONS_DB_PASSWORD}';
GRANT ALL PRIVILEGES ON db_operations.* TO 'operations_user'@'%';
SQL
