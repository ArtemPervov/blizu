export const dealStates = ["CREATED","ACCEPTED","IN_PROGRESS","DELIVERED","COMPLETED","CLOSED","CANCELLED","DISPUTED"] as const;
export type DealState = typeof dealStates[number];
export const logisticsStates = ["PENDING","IN_TRANSIT","ARRIVED","READY_FOR_PICKUP","HANDED_OVER"] as const;
export type LogisticsState = typeof logisticsStates[number];
export const dealStateKeys = {
  CREATED:"ui.dealCreated", ACCEPTED:"ui.dealAccepted", IN_PROGRESS:"ui.inProgress",
  DELIVERED:"ui.dealDelivered", COMPLETED:"ui.completed3", CLOSED:"ui.dealClosed",
  CANCELLED:"ui.dealCancelled", DISPUTED:"ui.disputeOpened",
} as const;
export type Deal = {
  id:string; listingId:string|null; requestId:string|null; buyerId:string; providerId:string;
  logisticianId:string|null; title:string; city:string; quantity:number; fixedPriceEur:number;
  status:DealState; logisticsStatus:LogisticsState|null; createdAt:string; acceptedAt:string|null;
  cancellationReason:string; contacts:null|{buyer:string;provider:string};
};
