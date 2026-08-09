import * as fs from 'fs';
import * as path from 'path';
import * as dotenv from 'dotenv';

dotenv.config();

const HASURA_URL = process.env.HASURA_URL || 'http://localhost:8080';
const ADMIN_SECRET = process.env.ADMIN_SECRET || 'admin-secret';

async function exportMetadata() {
  console.log('Exporting Hasura metadata from server...');
  try {
    const res = await fetch(`${HASURA_URL}/v1/metadata`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Hasura-Admin-Secret': ADMIN_SECRET,
      },
      body: JSON.stringify({
        type: 'export_metadata',
        version: 2,
        args: {},
      }),
    });

    if (!res.ok) {
      const err = await res.json();
      throw new Error(`Failed to export metadata: ${JSON.stringify(err)}`);
    }

    const data = await res.json();
    const metadataDir = path.join(__dirname, '../../hasura/metadata');
    if (!fs.existsSync(metadataDir)) {
      fs.mkdirSync(metadataDir, { recursive: true });
    }

    const filePath = path.join(metadataDir, 'metadata.json');
    fs.writeFileSync(filePath, JSON.stringify(data, null, 2), 'utf8');
    console.log(`Successfully exported Hasura metadata to ${filePath}`);
    process.exit(0);
  } catch (e) {
    console.error('Error exporting metadata:', e);
    process.exit(1);
  }
}

exportMetadata();
