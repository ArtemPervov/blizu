import { z } from "zod";
import { uiMessages } from "../shared/ui-messages.js";
import { Store } from "./db.js";
import { HttpError } from "./errors.js";

export const slotFields = {
  listingType:z.enum(['standard','advance_slot']).default('standard'),
  deliveryIncluded:z.boolean().default(false), routeOrigin:z.string().trim().max(120).nullable().default(null),
  routeDestination:z.string().trim().max(120).nullable().default(null),
  totalQuota:z.number().finite().positive().max(1000000).nullable().default(null),
  quotaUnit:z.enum(['seats','eur_share','kg','portions']).nullable().default(null),
  minThresholdEur:z.number().min(0).max(140).nullable().default(null),
  maxCapEur:z.number().positive().max(140).nullable().default(null),
  prepaymentRequired:z.boolean().default(false),
  slotDeadlineAt:z.iso.datetime({offset:true}).transform(s=>new Date(s).toISOString()).nullable().default(null),
  slotExecutionAt:z.iso.datetime({offset:true}).transform(s=>new Date(s).toISOString()).nullable().default(null),
};
export const slotInput=z.object(slotFields);
export function writeSlot(store:Store,id:string,input:z.infer<typeof slotInput>,category:string) {
  const quota=input.listingType==='advance_slot';
  if(quota && (!input.totalQuota || !input.quotaUnit || !input.slotDeadlineAt || !input.slotExecutionAt ||
    input.slotDeadlineAt>=input.slotExecutionAt || Date.parse(input.slotDeadlineAt)<=Date.now() ||
    (['seats','portions'].includes(input.quotaUnit) && !Number.isInteger(input.totalQuota))))
    throw new HttpError(400,uiMessages["ui.slotFieldsInvalid"]);
  if(!quota && (input.totalQuota!==null || input.quotaUnit!==null)) throw new HttpError(400,uiMessages["ui.slotFieldsInvalid"]);
  if(category==='carpool' && quota && (!input.routeOrigin || !input.routeDestination || input.quotaUnit!=='seats'))
    throw new HttpError(400,uiMessages["ui.slotFieldsInvalid"]);
  if(category==='group_buy' && quota && (input.quotaUnit!=='eur_share' || input.minThresholdEur===null || input.maxCapEur===null ||
    input.minThresholdEur>input.maxCapEur || input.minThresholdEur>input.totalQuota! || input.totalQuota!>input.maxCapEur)) throw new HttpError(400,uiMessages["ui.slotFieldsInvalid"]);
  store.run(`UPDATE listings SET deliveryIncluded=?,routeOrigin=?,routeDestination=?,totalQuota=?,availableQuota=?,quotaUnit=?,
    minThresholdCents=?,maxCapCents=?,prepaymentRequired=?,slotDeadlineAt=?,slotExecutionAt=?,listingType=? WHERE id=?`,
    Number(input.deliveryIncluded),input.routeOrigin,input.routeDestination,input.totalQuota,input.totalQuota,input.quotaUnit,
    input.minThresholdEur===null?null:Math.round(input.minThresholdEur*100),input.maxCapEur===null?null:Math.round(input.maxCapEur*100),
    Number(input.prepaymentRequired),input.slotDeadlineAt,input.slotExecutionAt,input.listingType,id);
}
