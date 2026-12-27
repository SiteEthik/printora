import { it, expect } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync, readdirSync } from "node:fs";
import { combos, day, live } from "@/lib/access";
it("uses IST and checks expiry", () => {
  expect(combos.length).toBe(20);
  expect(day("2026-12-24T18:30:00Z")).toBe("2026-12-25");
  expect(
    live(
      { active: true, subscription: "active", valid_until: "2025-01-01" },
      Date.parse("2025-01-01"),
    ),
  ).toBe(false);
});
it("isolates stores and enforces plan, print and bill transitions", async () => {
  const db = new PGlite();
  try {
    await db.exec(
      `create role authenticated; create role anon; create role service_role bypassrls;create schema auth; create table auth.users(id uuid primary key,email text default 'owner@example.test',email_confirmed_at timestamptz default now());create table auth.sessions(id uuid primary key,user_id uuid,created_at timestamptz,not_after timestamptz); create function auth.jwt() returns jsonb language sql as $$ select jsonb_build_object('session_id',current_setting('test.sid',true)) $$;create function auth.uid() returns uuid language sql as $$select nullif(current_setting('test.uid',true),'')::uuid$$;create schema storage;create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);create table storage.objects(bucket_id text,name text);create function storage.foldername(text) returns text[] language sql as $$select string_to_array($1,'/')$$;create publication supabase_realtime;`,
    );
    for (const f of readdirSync("supabase/migrations").sort())
      if (f.endsWith(".sql"))
        await db.exec(
          readFileSync("supabase/migrations/" + f, "utf8").replace(
            "create extension if not exists pgcrypto;",
            "",
          ),
        );
    const q = async (sql: string) =>
      (await db.query<{ v: string }>(sql)).rows[0]?.v;
    const user = () =>
      q("insert into auth.users values(gen_random_uuid()) returning id v");
    const a = await user(),
      b = await user();
    const session = crypto.randomUUID();
    await db.exec(
      `insert into private.platform_access(user_id,registered_email) values('${a}','owner@example.test'); insert into auth.sessions values('${session}','${a}',now(),null);set test.uid='${a}';set test.sid='${session}';set role authenticated`,
    );
    const role = () => q("select platform_role() v");
    expect(await role()).toBe("setup");
    await expect(
      q(`select activate_platform_admin('${a}') v`),
    ).rejects.toThrow();
    await db.exec("reset role");
    expect(await q(`select activate_platform_admin('${b}') v`)).toBe(false);
    expect(await q(`select activate_platform_admin('${a}') v`)).toBe(true);
    expect(await role()).toBe("refresh");
    await db.exec(
      "update auth.sessions set created_at=now()+interval '1 second'",
    );
    expect(await role()).toBe("active");
    await db.exec(`set test.uid='${b}'`);
    expect(await role()).toBe("none");
    expect(await q("select consume_request('store',1) v")).toBe(true);
    expect(await q("select consume_request('store',1) v")).toBe(false);
    const open = (u: string, slug: string) =>
      q(
        `select open_store('${u}','{"slug":"${slug}","name":"Print shop"}','[{"paper":"A4","mode":"bw","side":"single","price":2}]') v`,
      );
    const sid = await open(a, "shop-one"),
      other = await open(b, "shop-two");
    const plan = (id: string, action = "approve") =>
      q(`select store_plan('${a}','${id}','${action}',30,null) v`);
    const order = () =>
      q(
        `insert into print_orders(shop_id,public_id,status,verification_hash,settings,total_pages,estimated_amount,idempotency_key) values('${sid}','SP1','pending','x','{}',2,4,'one') returning id v`,
      );
    await expect(order()).rejects.toThrow("inactive");
    await plan(sid);
    await plan(other);
    await db.exec(`set test.uid='${a}';set role authenticated`);
    expect(await q("select string_agg(id::text,',') v from shops")).toBe(sid);
    await expect(plan(other, "suspend")).rejects.toThrow();
    await db.exec("reset role");
    const oid = await order();
    const device = await q(
      `insert into printer_devices(shop_id,name,device_id,token_hash) values('${sid}','PC',gen_random_uuid(),repeat('a',64)) returning id v`,
    );
    const p = await q(
      `insert into printers(shop_id,device_id,name,system_name,online,last_seen_at) values('${sid}','${device}','Laser','Laser',true,now()) returning id v`,
    );
    await db.exec(
      `insert into order_files(shop_id,order_id,storage_path,original_name,mime_type,size_bytes,page_count) values('${sid}','${oid}','private','a.pdf','application/pdf',11,2)`,
    );
    const job = () =>
      q(
        `insert into print_jobs(shop_id,order_id,printer_id,settings,idempotency_key) values('${sid}','${oid}','${p}','{}',gen_random_uuid()) returning id v`,
      );
    await db.exec("update shops set retention_minutes=25");
    await job();
    await expect(job()).rejects.toThrow();
    const claim = () =>
      q(`select id v from claim_next_print_job('${device}','${sid}')`);
    expect(await claim()).toBeTruthy();
    expect(await claim()).toBeUndefined();
    await db.exec("update print_jobs set status='failed'");
    expect(
      await q(
        "select (delete_at between now()+interval '24 minutes' and now()+interval '26 minutes') v from print_orders",
      ),
    ).toBe(true);
    await db.exec("update shops set retention_minutes=10");
    await job();
    expect(await q("select delete_at is null as v from print_orders")).toBe(
      true,
    );
    await claim();
    await db.exec(
      "update print_jobs set status='downloading' where status='claimed'; update print_jobs set status='spooling' where status='downloading'",
    );
    await expect(
      db.exec("update print_jobs set status='failed'"),
    ).rejects.toThrow("unsafe retry");
    await expect(
      db.exec("update print_orders set status='completed'"),
    ).rejects.toThrow("verify");
    await db.exec(
      "update print_jobs set status='spooled' where status='spooling'",
    );
    const deadline = await q("select delete_at::text v from print_orders");
    expect(deadline).toBeTruthy();
    await db.exec(
      "update print_orders set status='completed',completed_at=now()",
    );
    expect(await q("select delete_at::text v from print_orders")).toBe(
      deadline,
    );
    expect(await q(`select store_totals('${sid}')->>'sales' v`)).toBe("4.00");
    expect(
      await q(
        "select (delete_at between now()+interval '9 minutes' and now()+interval '11 minutes') v from print_orders",
      ),
    ).toBe(true);
    const repeatJob = () =>
      q(
        `insert into print_jobs(shop_id,order_id,printer_id,settings,idempotency_key,is_reprint) values('${sid}','${oid}','${p}','{}',gen_random_uuid(),true) returning id v`,
      );
    await repeatJob();
    await expect(repeatJob()).rejects.toThrow();
    await claim();
    await db.exec(
      "update print_jobs set status='downloading' where status='claimed'; update print_jobs set status='spooling' where status='downloading'; update print_jobs set status='spooled' where status='spooling'",
    );
    expect(await q("select count(*)::text v from payments_or_bills")).toBe("1");
    expect(await q("select status v from print_orders")).toBe("completed");
    await db.exec(
      "update print_orders set delete_at=now()-interval '1 second'",
    );
    await expect(repeatJob()).rejects.toThrow("expired");
    await plan(sid, "suspend");
    await db.exec("set role authenticated");
    expect(await q("select id v from shops")).toBeUndefined();
  } finally {
    await db.close();
  }
}, 30000);
