import {
  Sequelize,
  DataTypes,
  Model,
  InferAttributes,
  InferCreationAttributes,
  CreationOptional,
} from 'sequelize';
import path from 'node:path';
import fs from 'node:fs';
import crypto from 'node:crypto';
import { nowIso } from './time.js';

const DB_PATH = process.env.DB_PATH || path.resolve(process.cwd(), 'data', 'notes.db');
fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });

export const sequelize = new Sequelize({
  dialect: 'sqlite',
  storage: DB_PATH,
  logging: false,
});

export class User extends Model<InferAttributes<User>, InferCreationAttributes<User>> {
  declare id: CreationOptional<number>;
  declare password_hash: string;
  declare created_at: CreationOptional<string>;
}

User.init(
  {
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    password_hash: { type: DataTypes.STRING, allowNull: false, unique: true },
    created_at: {
      type: DataTypes.TEXT,
      allowNull: false,
      defaultValue: Sequelize.literal("(datetime('now'))"),
    },
  },
  { sequelize, tableName: 'users', timestamps: false, underscored: true },
);

export class NoteModel extends Model<
  InferAttributes<NoteModel>,
  InferCreationAttributes<NoteModel>
> {
  declare id: CreationOptional<number>;
  declare title: string;
  declare content: string;
  declare user_id: number;
  // Text from before the first remix, so a remix never destroys it; null when never remixed
  declare original_content: CreationOptional<string | null>;
  // Chosen by the browser for a new note, so that asking twice makes one note; null without one
  declare create_key: CreationOptional<string | null>;
  declare created_at: CreationOptional<string>;
  declare updated_at: CreationOptional<string>;
}

NoteModel.init(
  {
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    title: { type: DataTypes.TEXT, allowNull: false },
    content: { type: DataTypes.TEXT, allowNull: false },
    user_id: { type: DataTypes.INTEGER, allowNull: false },
    original_content: { type: DataTypes.TEXT, allowNull: true, defaultValue: null },
    create_key: { type: DataTypes.TEXT, allowNull: true, defaultValue: null },
    // Older rows can hold SQLite's "YYYY-MM-DD HH:MM:SS" instead of ISO; read them with toIso
    created_at: { type: DataTypes.TEXT, allowNull: false, defaultValue: nowIso },
    updated_at: { type: DataTypes.TEXT, allowNull: false, defaultValue: nowIso },
  },
  {
    sequelize,
    tableName: 'notes',
    timestamps: false,
    underscored: true,
    indexes: [{ fields: ['user_id', 'updated_at'] }],
  },
);

User.hasMany(NoteModel, { foreignKey: 'user_id' });
NoteModel.belongsTo(User, { foreignKey: 'user_id' });

// Remixes used per UTC day, per subject ("user:<id>" or "ip:<address>"); see remixQuota.ts
export class RemixUsage extends Model<
  InferAttributes<RemixUsage>,
  InferCreationAttributes<RemixUsage>
> {
  declare day: string;
  declare subject: string;
  declare count: number;
}

RemixUsage.init(
  {
    day: { type: DataTypes.TEXT, primaryKey: true },
    subject: { type: DataTypes.TEXT, primaryKey: true },
    count: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
  },
  { sequelize, tableName: 'remix_usage', timestamps: false },
);

// Ensure updated_at changes on updates (SQLite trigger may not always exist)
NoteModel.beforeUpdate((note) => {
  note.updated_at = nowIso();
});

// There's no migration system and sync() never alters existing tables, so add columns by hand
export const ensureColumns = async (db: Sequelize = sequelize) => {
  const [cols] = await db.query('PRAGMA table_info(notes)');
  const names = (cols as { name: string }[]).map((c) => c.name);
  for (const name of ['original_content', 'create_key']) {
    if (!names.includes(name)) await db.query(`ALTER TABLE notes ADD COLUMN ${name} TEXT`);
  }
  // Not among the model's indexes: sync() would want it before the column is there
  await db.query(
    'CREATE UNIQUE INDEX IF NOT EXISTS notes_user_id_create_key ON notes (user_id, create_key)',
  );
};

// PASSWORD opens a ready-made notebook, with a welcome note if the database is new. The value in
// .env.example counts as not set.
export const seedDefaultNotebook = async (password: string | undefined) => {
  if (!password || password === 'changeme') return;
  const password_hash = crypto.createHash('sha256').update(password).digest('hex');
  const [user] = await User.findOrCreate({ where: { password_hash }, defaults: { password_hash } });
  if ((await NoteModel.count()) === 0) {
    await NoteModel.create({
      title: 'Welcome to Notes',
      content: 'This is your first note. Start typing!',
      user_id: user.id,
    });
  }
};

export const initDb = async () => {
  await sequelize.sync();
  await ensureColumns();
  await seedDefaultNotebook(process.env.PASSWORD);
};
