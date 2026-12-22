// Kör migreringarna i en riktig Postgres (PGlite, i minnet) och testar
// hushållsflödet och RLS så som appen använder dem.
import { readFileSync, readdirSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";
import { beforeEach, describe, expect, it } from "vitest";

const MAPP = new URL("./migrations/", import.meta.url);
const ANNA = "11111111-1111-1111-1111-111111111111";
const BO = "22222222-2222-2222-2222-222222222222";

let db: PGlite;

async function som(anvandare: string) {
  await db.exec(`reset role; select set_config('app.uid', '${anvandare}', false); set role authenticated;`);
}
async function somAdmin() {
  await db.exec("reset role;");
}
async function rader<T = Record<string, unknown>>(sql: string) {
  return (await db.query<T>(sql)).rows;
}
async function skapaHushall() {
  return (await rader<{ id: string; name: string }>("select * from public.get_or_create_household()"))[0];
}

beforeEach(async () => {
  db = new PGlite({ extensions: { pgcrypto } });
  // Minsta möjliga av det Supabase annars tillhandahåller.
  await db.exec(`
    create role authenticated;
    create schema auth;
    grant usage on schema auth to authenticated;
    create table auth.users (id uuid primary key, email text, raw_user_meta_data jsonb);
    create function auth.uid() returns uuid language sql stable
      as $$ select nullif(current_setting('app.uid', true), '')::uuid $$;
  `);
  for (const fil of readdirSync(MAPP).filter((f) => f.endsWith(".sql")).sort()) {
    await db.exec(readFileSync(new URL(fil, MAPP), "utf8"));
  }
  await db.exec(`insert into auth.users values ('${ANNA}', 'anna@example.se', '{}'), ('${BO}', 'bo@example.se', '{}');`);
}, 30_000);

describe("första hushållet", () => {
  it("skapas vid första inloggningen med användaren som ägare", async () => {
    await som(ANNA);
    const hushall = await skapaHushall();
    expect(hushall.name).toBe("Mitt hushåll");
    expect(await rader("select role from household_members")).toEqual([{ role: "owner" }]);
  });

  it("återanvänds vid nästa inloggning", async () => {
    await som(ANNA);
    const forsta = await skapaHushall();
    expect((await skapaHushall()).id).toBe(forsta.id);
    expect(await rader("select id from households")).toHaveLength(1);
  });

  it("nekas utan inloggning", async () => {
    await som("");
    await expect(skapaHushall()).rejects.toThrow(/not authenticated/);
  });
});

describe("isolering mellan hushåll", () => {
  it("en annan användare kan varken läsa, ändra eller ta bort", async () => {
    await som(ANNA);
    const { id } = await skapaHushall();
    await db.exec(`insert into bills (household_id, supplier, category, amount, due_date) values ('${id}', 'Elbolaget', 'el', 500, '2027-01-10')`);

    await som(BO);
    await skapaHushall();
    expect(await rader("select * from bills")).toEqual([]);
    expect(await rader("update bills set amount = 1 returning id")).toEqual([]);
    expect(await rader("delete from bills returning id")).toEqual([]);

    await som(ANNA);
    expect(await rader("select amount::int as amount from bills")).toEqual([{ amount: 500 }]);
  });
});

describe("radera konto", () => {
  it("tar bort hushållet och all data när personen är ensam", async () => {
    await som(ANNA);
    const { id } = await skapaHushall();
    await db.exec(`insert into bills (household_id, supplier, category, amount, due_date) values ('${id}', 'Elbolaget', 'el', 500, '2027-01-10')`);
    await db.exec("select public.delete_my_account()");

    await somAdmin();
    expect(await rader("select id from households")).toEqual([]);
    expect(await rader("select id from bills")).toEqual([]);
    expect(await rader("select id from profiles")).toEqual([{ id: BO }]);
    expect(await rader("select id from auth.users")).toEqual([{ id: BO }]);
  });

  it("låter den andra behålla hushållet och bli ägare", async () => {
    await som(ANNA);
    const { id } = await skapaHushall();
    await db.exec(`
      insert into household_members (household_id, user_id) values ('${id}', '${BO}');
      insert into bills (household_id, supplier, category, amount, due_date) values ('${id}', 'Elbolaget', 'el', 500, '2027-01-10');
      insert into chores (household_id, title, due_date) values ('${id}', 'Dammsuga', '2027-01-10');
      insert into shopping_items (household_id, name) values ('${id}', 'Mjölk');
      insert into contracts (household_id, category, name, supplier) values ('${id}', 'el', 'Elavtal', 'Elbolaget');
      select public.delete_my_account();
    `);

    await som(BO);
    expect(await rader("select user_id, role from household_members")).toEqual([{ user_id: BO, role: "owner" }]);
    for (const tabell of ["bills", "chores", "shopping_items", "contracts"]) {
      expect(await rader(`select created_by from ${tabell}`)).toEqual([{ created_by: null }]);
    }
  });
});
