require('dotenv').config();
const fs = require('node:fs');
const path = require('node:path');
const mysql = require('mysql2/promise');

async function exportMeals() {
  const backendDir = path.join(__dirname, '..', '..');
  const migrationsDir = path.join(backendDir, 'migrations');

  const connection = await mysql.createConnection({
    host: process.env.DB_HOST || 'localhost',
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || '',
    database: process.env.DB_NAME || 'nutrimeal_db',
    port: Number(process.env.DB_PORT) || 3306,
  });

  try {
    const [meals] = await connection.query('SELECT * FROM meals ORDER BY created_at, id');
    if (meals.length === 0) {
      console.log('Tabel meals kosong, tidak ada yang diekspor.');
      return;
    }

    // created_at & updated_at dibiarkan diisi otomatis oleh database
    const columns = Object.keys(meals[0]).filter((c) => !['created_at', 'updated_at'].includes(c));
    const columnList = columns.map((c) => `\`${c}\``).join(', ');
    const rows = meals
      .map((meal) => `(${columns.map((c) => connection.escape(meal[c])).join(', ')})`)
      .join(',\n');
    const updates = columns
      .filter((c) => c !== 'id')
      .map((c) => `  \`${c}\` = VALUES(\`${c}\`)`)
      .join(',\n');

    const sql = `INSERT INTO \`meals\` (${columnList}) VALUES\n${rows}\nON DUPLICATE KEY UPDATE\n${updates};\n`;

    const lastNumber = Math.max(0, ...fs.readdirSync(migrationsDir).map((f) => parseInt(f, 10) || 0));
    const fileName = `${String(lastNumber + 1).padStart(3, '0')}_sync_meals.sql`;
    fs.writeFileSync(path.join(migrationsDir, fileName), sql, 'utf8');
    console.log(`${meals.length} menu diekspor ke migrations/${fileName}`);

    // Folder uploads ada di .gitignore, jadi gambar harus ditambahkan dengan -f
    const images = [...new Set(meals.map((m) => m.image_url).filter((u) => u && u.startsWith('/uploads/')))];
    const found = [];
    for (const url of images) {
      const relative = `public${url}`;
      if (fs.existsSync(path.join(backendDir, relative))) found.push(relative);
      else console.warn(`Gambar tidak ditemukan: ${relative}`);
    }

    console.log('\nPerintah selanjutnya (dari folder backend):\n');
    console.log(`git add migrations/${fileName}`);
    found.forEach((file) => console.log(`git add -f "${file}"`));
  } finally {
    await connection.end();
  }
}

exportMeals().catch((error) => {
  console.error('Ekspor gagal:', error.message);
  process.exitCode = 1;
});
