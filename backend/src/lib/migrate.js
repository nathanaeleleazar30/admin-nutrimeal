require('dotenv').config();
const fs = require('node:fs/promises');
const path = require('node:path');
const mysql = require('mysql2/promise');

async function runMigrations() {
  const database = process.env.DB_NAME || 'nutrimeal_db';
  if (!/^[A-Za-z0-9_]+$/.test(database)) {
    throw new Error('DB_NAME may contain only letters, numbers, and underscores.');
  }

  const isSslEnabled = String(process.env.DB_SSL || 'false').toLowerCase() === 'true';

  const connection = await mysql.createConnection({
    host: process.env.DB_HOST || 'localhost',
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || '',
    port: Number(process.env.DB_PORT) || 3306,
    ssl: isSslEnabled ? { rejectUnauthorized: false } : undefined,
    multipleStatements: true,
  });

  try {
    try {
      await connection.query(
        `CREATE DATABASE IF NOT EXISTS \`${database}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`
      );
    } catch (dbCreateErr) {
      // Pada database cloud terkelola (Aiven, RDS, TiDB), user sering kali tidak memiliki privilege CREATE DATABASE
      console.log(`ℹ️  CREATE DATABASE dilewati atau menggunakan database yang sudah ada: ${dbCreateErr.message}`);
    }
    await connection.changeUser({ database });
    await connection.query(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        name VARCHAR(255) NOT NULL PRIMARY KEY,
        applied_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
    `);

    const [appliedRows] = await connection.query('SELECT name FROM schema_migrations');
    const applied = new Set(appliedRows.map((row) => row.name));
    const migrationsDirectory = path.join(__dirname, '..', '..', 'migrations');
    const migrationFiles = (await fs.readdir(migrationsDirectory))
      .filter((file) => file.endsWith('.sql'))
      .sort();

    for (const file of migrationFiles) {
      if (applied.has(file)) {
        console.log(`⏭️  Already applied: ${file}`);
        continue;
      }

      let sql = await fs.readFile(path.join(migrationsDirectory, file), 'utf8');
      if (sql.charCodeAt(0) === 0xFEFF) {
        sql = sql.slice(1);
      }
      sql = sql.replace(/^\uFEFF/, '').trim();
      await connection.query(sql);
      await connection.execute('INSERT INTO schema_migrations (name) VALUES (?)', [file]);
      console.log(`✅ Applied: ${file}`);
    }

    console.log(`🎉 Migrations complete for local database '${database}'.`);
  } finally {
    await connection.end();
  }
}

runMigrations().catch((error) => {
  console.error('❌ Migration failed:', error.message);
  process.exitCode = 1;
});