import type {DatabaseSync} from 'node:sqlite';

export function migrateMiniAppSchema(db:DatabaseSync){
  if((db.prepare('PRAGMA user_version').get() as {user_version:number}).user_version>=13)return;
  db.exec(`ALTER TABLE telegram_mini_app_receipts ADD COLUMN clientDigest TEXT;
    PRAGMA user_version=13;`);
}
