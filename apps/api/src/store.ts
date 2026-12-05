import pg from "pg";
import { randomUUID } from "node:crypto";
import { passwordHash, passwordMatches } from "./security.js";
import type { Store, Project } from "./contracts.js";
const projectColumns =
  'p.id, p.workspace_id AS "workspaceId", p.name, p.origins';
export class PostgresStore implements Store {
  constructor(readonly pool: pg.Pool) {}
  async register(email: string, password: string, workspace: string) {
    const encoded = await passwordHash(password);
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      const id = randomUUID(),
        wid = randomUUID();
      await client.query(
        "INSERT INTO users(id,email,password_hash) VALUES($1,$2,$3)",
        [id, email, encoded],
      );
      await client.query("INSERT INTO workspaces(id,name) VALUES($1,$2)", [
        wid,
        workspace,
      ]);
      await client.query(
        "INSERT INTO memberships(user_id,workspace_id) VALUES($1,$2)",
        [id, wid],
      );
      await client.query("COMMIT");
      return { id, email };
    } catch (e) {
      await client.query("ROLLBACK");
      throw e;
    } finally {
      client.release();
    }
  }
  async login(email: string, password: string) {
    const { rows } = await this.pool.query(
      "SELECT id,email,password_hash FROM users WHERE email=$1",
      [email],
    );
    // Always do a password derivation, including for unknown users.
    const row = rows[0];
    const valid = await passwordMatches(
      password,
      row?.password_hash ??
        "00000000000000000000000000000000:" + "00".repeat(64),
    );
    return row && valid ? { id: row.id, email: row.email } : null;
  }
  async createSession(userId: string, hash: string) {
    await this.pool.query("DELETE FROM sessions WHERE expires_at < now()");
    await this.pool.query(
      "INSERT INTO sessions(token_hash,user_id,expires_at) VALUES($1,$2,now()+interval '7 days')",
      [hash, userId],
    );
  }
  async session(hash: string) {
    return (
      (
        await this.pool.query(
          'SELECT user_id AS "userId" FROM sessions WHERE token_hash=$1 AND expires_at>now()',
          [hash],
        )
      ).rows[0] ?? null
    );
  }
  async deleteSession(hash: string) {
    await this.pool.query("DELETE FROM sessions WHERE token_hash=$1", [hash]);
  }
  async workspaces(userId: string) {
    return (
      await this.pool.query(
        "SELECT w.id,w.name FROM workspaces w JOIN memberships m ON m.workspace_id=w.id WHERE m.user_id=$1 ORDER BY w.created_at",
        [userId],
      )
    ).rows;
  }
  async createWorkspace(userId: string, name: string) {
    const client = await this.pool.connect(),
      id = randomUUID();
    try {
      await client.query("BEGIN");
      await client.query("INSERT INTO workspaces(id,name) VALUES($1,$2)", [
        id,
        name,
      ]);
      await client.query(
        "INSERT INTO memberships(user_id,workspace_id) VALUES($1,$2)",
        [userId, id],
      );
      await client.query("COMMIT");
      return { id, name };
    } catch (e) {
      await client.query("ROLLBACK");
      throw e;
    } finally {
      client.release();
    }
  }
  async projects(userId: string): Promise<Project[]> {
    return (
      await this.pool.query(
        `SELECT ${projectColumns} FROM projects p JOIN memberships m ON m.workspace_id=p.workspace_id WHERE m.user_id=$1 ORDER BY p.created_at`,
        [userId],
      )
    ).rows;
  }
  async project(userId: string, projectId: string): Promise<Project | null> {
    return (
      (
        await this.pool.query(
          `SELECT ${projectColumns} FROM projects p JOIN memberships m ON m.workspace_id=p.workspace_id WHERE m.user_id=$1 AND p.id=$2`,
          [userId, projectId],
        )
      ).rows[0] ?? null
    );
  }
  async createProject(
    userId: string,
    workspaceId: string,
    name: string,
    origins: string[],
    keyHash: string,
  ): Promise<Project | null> {
    return (
      (
        await this.pool.query(
          `INSERT INTO projects(id,workspace_id,name,origins,key_hash)
      SELECT $1,$2,$3,$4,$5 WHERE EXISTS(SELECT 1 FROM memberships WHERE user_id=$6 AND workspace_id=$2)
      RETURNING id, workspace_id AS "workspaceId",name,origins`,
          [randomUUID(), workspaceId, name, origins, keyHash, userId],
        )
      ).rows[0] ?? null
    );
  }
  async projectByKey(hash: string): Promise<Project | null> {
    return (
      (
        await this.pool.query(
          `SELECT ${projectColumns} FROM projects p WHERE key_hash=$1`,
          [hash],
        )
      ).rows[0] ?? null
    );
  }
  async rotateKey(userId: string, projectId: string, hash: string) {
    return (
      (
        await this.pool.query(
          "UPDATE projects p SET key_hash=$3 FROM memberships m WHERE p.workspace_id=m.workspace_id AND m.user_id=$1 AND p.id=$2",
          [userId, projectId, hash],
        )
      ).rowCount === 1
    );
  }
  async health() {
    await this.pool.query("SELECT 1");
  }
}
