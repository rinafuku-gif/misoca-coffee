import type { ExperienceDateRequest, ExperienceDateRequestUpdate } from "./experience-date-request";

interface Statement {
  bind(...values: (number|string|null)[]): Statement;
  first<T>(column?:string): Promise<T|null>;
}

interface Session {
  prepare(sql:string): Statement;
}

/** Every change, including its pending notification, commits under one revision. */
export function createExperienceDateRequestStore(session:Session, now:()=>number=Date.now) {
  const decode = (raw:string|null): ExperienceDateRequest|null => raw===null ? null : JSON.parse(raw);
  async function read(id:string) {
    const raw = await session.prepare(
      "SELECT record FROM roast_experience_date_requests WHERE id = ?"
    ).bind(id).first<string>("record");
    return decode(raw);
  }
  return {
    read,
    async create(record:ExperienceDateRequest) {
      if (!record.voucher || record.revision!==1 || record.state!=="requested") return null;
      const raw=await session.prepare(`
        INSERT INTO roast_experience_date_requests(id,voucher_id,revision,state,record,updated_at)
        VALUES(?,?,?,?,?,?) ON CONFLICT DO NOTHING RETURNING record
      `).bind(record.id,record.voucher,record.revision,record.state,JSON.stringify(record),now()).first<string>("record");
      return raw===null ? read(record.id) : decode(raw);
    },
    async compareAndSet(id:string,revision:number,update:ExperienceDateRequestUpdate) {
      const {record,notice}=update;
      if (record.id!==id || !record.voucher || record.revision!==revision+1) return false;
      const changed=await session.prepare(`
        UPDATE roast_experience_date_requests SET revision=?,state=?,record=?,next_notice=?,updated_at=?
        WHERE id=? AND revision=? AND voucher_id=? RETURNING revision
      `).bind(record.revision,record.state,JSON.stringify(record),notice ? JSON.stringify(notice) : null,now(),
        id,revision,record.voucher).first<number>("revision");
      return changed===record.revision;
    },
  };
}
