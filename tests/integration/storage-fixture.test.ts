import { expect, test } from "vitest";
import { withTestSchema } from "../support/test-postgres.ts";

test("the Postgres harness can distinguish scoped, historical, and conflicting versions", async () => {
  await withTestSchema(async (pool, schema) => {
    const table = `"${schema}".policy_fixture`;
    await pool.query(`CREATE TABLE ${table} (
      workspace text NOT NULL, center text NOT NULL, record text NOT NULL,
      version integer NOT NULL, valid_from date NOT NULL, valid_until date NOT NULL,
      CHECK (valid_from < valid_until),
      PRIMARY KEY (workspace, center, record, version)
    )`);
    await pool.query(`INSERT INTO ${table} VALUES
      ('alpha', 'oaks', 'fees', 1, '2027-01-01', '2027-11-10'),
      ('alpha', 'oaks', 'fees', 2, '2027-11-10', '2028-01-01'),
      ('alpha', 'oaks', 'fees_secondary', 1, '2027-11-11', '2028-01-01'),
      ('alpha', 'elsewhere', 'fees', 77, '2027-01-01', '2028-01-01'),
      ('beta', 'oaks', 'fees', 99, '2027-01-01', '2028-01-01')`);

    async function applicable(workspace: string, date: string) {
      const { rows } = await pool.query<{ record: string; version: number }>(`SELECT record, version FROM ${table}
        WHERE workspace = $1 AND center = $2 AND valid_from <= $3::date AND $3::date < valid_until
        ORDER BY record`, [workspace, "oaks", date]);
      return rows;
    }

    expect(await applicable("alpha", "2027-11-09")).toEqual([{ record: "fees", version: 1 }]);
    expect(await applicable("alpha", "2027-11-10")).toEqual([{ record: "fees", version: 2 }]);
    expect(await applicable("alpha", "2027-11-11")).toEqual([{ record: "fees", version: 2 }, { record: "fees_secondary", version: 1 }]);
    expect(await applicable("beta", "2027-11-11")).toEqual([{ record: "fees", version: 99 }]);
    expect(await applicable("alpha", "2028-01-01")).toEqual([]);
  });
});

test("the Postgres harness exercises concurrent commits against scoped unique keys", async () => {
  await withTestSchema(async (pool, schema) => {
    const table = `"${schema}".booking_fixture`;
    await pool.query(`CREATE TABLE ${table} (
      workspace text NOT NULL, center text NOT NULL, slot text NOT NULL, action text NOT NULL,
      PRIMARY KEY (workspace, center, slot), UNIQUE (workspace, center, action)
    )`);

    async function commit(workspace: string, slot: string, action: string) {
      const { rowCount } = await pool.query(`INSERT INTO ${table} VALUES ($1, $2, $3, $4) ON CONFLICT DO NOTHING`, [workspace, "oaks", slot, action]);
      return rowCount;
    }

    const race = await Promise.all([commit("alpha", "monday", "one"), commit("alpha", "monday", "one")]);
    expect(race.sort()).toEqual([0, 1]);
    expect(await commit("alpha", "monday", "two")).toBe(0);
    expect(await commit("alpha", "tuesday", "one")).toBe(0);
    expect(await commit("beta", "monday", "one")).toBe(1);
  });
});
