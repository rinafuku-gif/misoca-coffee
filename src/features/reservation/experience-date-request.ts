import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { giftSlotSchema } from "../shop/gift-ticket-contract";
import { GROUP_MAX_GUESTS } from "./group-reservation-constants";
import { experienceBookingContact } from "./experience-reminders";

const slots = z.array(giftSlotSchema).min(1).max(3).refine(values =>
  new Set(values.map(slot => slot.day + "T" + slot.start)).size === values.length);
const fields = {
  requestId:z.uuid(), candidates:slots, contact:experienceBookingContact,
  channel:z.enum(["line","email"]), note:z.string().trim().max(500),
  ticket:z.string().regex(/^[a-f0-9]{64}$/),
};
export const experienceDateRequestSchema = z.discriminatedUnion("kind",[
  z.object({...fields,kind:z.literal("private"),guests:z.number().int().min(1).max(9)}).strict(),
  z.object({...fields,kind:z.literal("group"),guests:z.number().int().min(1).max(GROUP_MAX_GUESTS)}).strict(),
]);
type Slot = z.infer<typeof giftSlotSchema>;
type Input = z.infer<typeof experienceDateRequestSchema>;
type State = "requested" | "offered" | "confirming" | "confirmed" | "canceling" | "canceled" | "declined";
type NoticeKind = "offer" | "confirmation" | "canceled" | "declined";
type Notice = { id:string; kind:NoticeKind; offerToken?:string };
export type ExperienceDateRequest = {
  id:string; fingerprint:string; kind:Input["kind"]; guests:number; candidates:Slot[]; contact:Input["contact"];
  channel:Input["channel"]; lineSubject:string|null; voucher:string|null; note:string; revision:number; state:State;
  selected:Slot|null; offer:{digest:string;expiresAt:number}|null;
};
export type ExperienceDateRequestUpdate = { record:ExperienceDateRequest; notice?:Notice };
type Ports = {
  now():number;
  voucherForToken(token:string):Promise<{ id:string; kind:Input["kind"]; paidSeats:number }|null>;
  create(record:ExperienceDateRequest):Promise<ExperienceDateRequest|null>;
  read(id:string):Promise<ExperienceDateRequest|null>;
  compareAndSet(id:string, revision:number, update:ExperienceDateRequestUpdate):Promise<boolean>;
  calendar(record:ExperienceDateRequest, command:"confirm"|"cancel", key:string):Promise<"applied"|"conflict"|"unknown">;
};
const digest = (value:string) => createHash("sha256").update(value).digest("hex");
const sameSlot = (a:Slot,b:Slot) => a.day===b.day && a.start===b.start;

export function createExperienceDateRequests(ports:Ports) {
  const future = (slot:Slot) => Date.parse(slot.day+"T"+slot.start+":00+09:00") > ports.now();
  const notice = (record:ExperienceDateRequest,kind:NoticeKind,offerToken?:string):Notice => ({
    id:record.id+":"+record.revision+":"+kind,kind,...(offerToken && {offerToken}),
  });
  async function update(record:ExperienceDateRequest, fields:Partial<ExperienceDateRequest>, kind?:NoticeKind, token?:string) {
    const next={...record,...fields,revision:record.revision+1};
    return await ports.compareAndSet(record.id,record.revision,{record:next,...(kind && {notice:notice(next,kind,token)})}) ? next : null;
  }
  async function confirmCalendar(record:ExperienceDateRequest) {
    if (record.state!=="confirming" || !record.selected) return null;
    const result=await ports.calendar(record,"confirm",record.id+":confirm:"+record.revision);
    if (result==="unknown") return record;
    if (result==="conflict") return update(record,{state:"requested",selected:null});
    return update(record,{state:"confirmed"},"confirmation");
  }
  async function acceptSlot(record:ExperienceDateRequest, slot:Slot) {
    if (!future(slot)) return null;
    const next=await update(record,{selected:slot,state:"confirming",offer:null});
    return next && confirmCalendar(next);
  }
  return {
    async submit(raw:unknown, verifiedLineSubject?: string) {
      const parsed=experienceDateRequestSchema.safeParse(raw);
      if (!parsed.success || !parsed.data.candidates.every(future)) return null;
      const input=parsed.data;
      const lineSubject=input.channel==="line" && verifiedLineSubject && /^U[a-f0-9]{32}$/i.test(verifiedLineSubject) ? verifiedLineSubject : null;
      if (input.channel==="line" && !lineSubject) return null;
      const paid=await ports.voucherForToken(input.ticket);
      if (!paid || paid.kind!==input.kind || paid.paidSeats<input.guests) return null;
      const fingerprint=digest(JSON.stringify({...input,lineSubject}));
      const saved=await ports.create({id:input.requestId,fingerprint,kind:input.kind,guests:input.guests,contact:input.contact,
        candidates:input.candidates,channel:input.channel,lineSubject,voucher:paid.id,note:input.note,state:"requested",
        revision:1,offer:null,selected:null});
      return saved?.fingerprint===fingerprint ? saved : null;
    },
    async chooseCandidate(id:string, slot:Slot) {
      const record=await ports.read(id);
      return record?.state==="requested" && record.candidates.some(candidate=>sameSlot(candidate,slot))
        ? acceptSlot(record,slot) : null;
    },
    async propose(id:string,input:unknown) {
      const slot=giftSlotSchema.safeParse(input);
      if (!slot.success || !future(slot.data)) return null;
      const record=await ports.read(id);
      if (!record || !["requested","offered"].includes(record.state)) return null;
      const token=randomBytes(32).toString("hex");
      return update(record,{state:"offered",selected:slot.data,offer:{digest:digest(token),expiresAt:ports.now()+86_400_000}},"offer",token);
    },
    async acceptOffer(id:string,token:string) {
      const record=await ports.read(id);
      if (!record || record.state!=="offered" || !record.offer || !record.selected ||
        record.offer.expiresAt<=ports.now() || !/^[a-f0-9]{64}$/.test(token) ||
        !timingSafeEqual(Buffer.from(digest(token),"hex"),Buffer.from(record.offer.digest,"hex"))) return null;
      return acceptSlot(record,record.selected);
    },
    async reconcile(id:string) {
      const record=await ports.read(id);
      return record && confirmCalendar(record);
    },
    async close(id:string, action:"cancel"|"decline") {
      let record=await ports.read(id);
      if (!record) return null;
      if (record.state==="canceled" || record.state==="declined") return record;
      if (record.state==="confirming") return null;
      if (action==="decline" && !["requested","offered"].includes(record.state)) return null;
      if (record.state==="confirmed") record=await update(record,{state:"canceling"});
      if (!record) return null;
      if (record.state==="canceling" && await ports.calendar(record,"cancel",record.id+":cancel:"+record.revision)!=="applied") return record;
      const state=action==="cancel" ? "canceled" : "declined";
      return update(record,{state,offer:null},state);
    },
  };
}
