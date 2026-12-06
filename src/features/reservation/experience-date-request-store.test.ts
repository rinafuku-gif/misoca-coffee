import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { expect, it } from "vitest";
import { createExperienceDateRequests } from "./experience-date-request";
import { createExperienceDateRequestStore } from "./experience-date-request-store";

const { DatabaseSync } = createRequire(import.meta.url)("node:sqlite") as {
  DatabaseSync: new(path:string) => {
    exec(query:string):void;
    prepare(query:string):{get(...values:(number|string|null)[]):Record<string,unknown>|undefined};
    close():void;
  };
};

it("stores one active request per paid voucher and queues each committed notice once", async () => {
  const sql = new DatabaseSync(":memory:");
  try {
    sql.exec(readFileSync(new URL("./experience-date-request-store.sql", import.meta.url), "utf8"));
    const now=()=>Date.parse("2026-12-06T10:00:00+09:00");
    const store=createExperienceDateRequestStore({
      prepare(query) {
        const statement=sql.prepare(query);
        function bind(...values:(number|string|null)[]) {
          return {
            bind,
            async first<T>(column?:string) {
              const row = statement.get(...values);
              return (column ? row?.[column] : row) as T|undefined ?? null;
            },
          };
        }
        return bind();
      },
    },now);
    const service=createExperienceDateRequests({
      ...store,
      now,
      voucherForToken:async token=>token==="a".repeat(64) ? {id:"synthetic-paid",kind:"private",paidSeats:3} : null,
      calendar:async()=>"applied",
    });
    const slot={day:"2026-12-20",start:"10:00"};
    const id="09ad20f2-d71f-4e93-ab2f-123456789abc";
    const other="9bad20f2-d71f-4e93-ab2f-123456789abc";
    const input={requestId:id,kind:"private",guests:3,ticket:"a".repeat(64),candidates:[slot],
      contact:{realName:"架空利用者",email:"example@example.invalid"},channel:"email",note:""};
    expect((await service.submit(input))?.id).toBe(id);
    expect((await service.submit(input))?.id).toBe(id);
    expect(await service.submit({...input,requestId:other})).toBeNull();
    expect(await service.submit({...input,note:"別条件"})).toBeNull();
    const offers=await Promise.all([service.chooseCandidate(id,slot),service.chooseCandidate(id,slot)]);
    expect(offers.filter(Boolean)).toHaveLength(1);
    expect((await store.read(id))?.state).toBe("confirmed");
    expect(sql.prepare("SELECT count(*) AS n FROM roast_experience_date_request_notices").get()?.n).toBe(1);
    expect((await service.close(id,"cancel"))?.state).toBe("canceled");
    expect((await service.submit({...input,requestId:other}))?.id).toBe(other);
    expect(sql.prepare("SELECT count(*) AS n FROM roast_experience_date_request_notices").get()?.n).toBe(2);
  } finally { sql.close(); }
});
