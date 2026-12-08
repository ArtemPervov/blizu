import type { Express,RequestHandler } from "express";
import multer from "multer";
import sharp from "sharp";
import {randomUUID} from "node:crypto";
import {writeFileSync,rmSync} from "node:fs";
import {resolve} from "node:path";
import {z} from "zod";
import {dealStates,logisticsStates} from "../shared/deals.js";
import {hasSystemRole} from "../shared/types.js";
import {uiMessages} from "../shared/ui-messages.js";
import type {AuthRequest} from "./app.js";
import {Store,now} from "./db.js";
import {HttpError} from "./errors.js";
import {acceptDealOffer,bookListing,dealRow,readDeal,recordNoShow,transitionDeal,transitionLogistics} from "./deals.js";

export function registerDealRoutes(app:Express,store:Store,requireUser:RequestHandler,uploadDir:string) {
  app.post('/api/listings/:id/book',requireUser,(req:AuthRequest,res)=>{
    const input=z.strictObject({quantity:z.number().finite().positive().max(1000000).default(1),key:z.string().min(16).max(128)}).parse(req.body);
    const result=bookListing(store,req.user!.id,String(req.params.id),input.quantity,input.key);
    res.status(result.created?201:200).json(result);
  });
  app.post('/api/deals/from-offer/:id',requireUser,(req:AuthRequest,res)=>{
    const result=acceptDealOffer(store,req.user!.id,String(req.params.id));
    res.status(result.created?201:200).json(result);
  });
  app.get('/api/deals/:id',requireUser,(req:AuthRequest,res)=>res.json({deal:readDeal(store,String(req.params.id),req.user!)}));
  app.patch('/api/deals/:id/status',requireUser,(req:AuthRequest,res)=>{
    const input=z.strictObject({status:z.enum(dealStates),reason:z.string().trim().max(2000).default('')}).parse(req.body);
    transitionDeal(store,String(req.params.id),req.user!,input.status,input.reason);res.json({ok:true});
  });
  app.patch('/api/deals/:id/logistics',requireUser,(req:AuthRequest,res)=>{
    const input=z.strictObject({status:z.enum(logisticsStates),trackingTag:z.string().trim().min(1).max(40).optional()}).parse(req.body);
    transitionLogistics(store,String(req.params.id),req.user!,input.status,input.trackingTag);res.json({ok:true});
  });
  app.post('/api/deals/:id/no-show',requireUser,(req:AuthRequest,res)=>{
    const input=z.strictObject({userId:z.string().min(1).max(100),reason:z.string().trim().min(10).max(2000)}).parse(req.body);
    const result=recordNoShow(store,String(req.params.id),req.user!,input.userId,input.reason);
    res.status(result.recorded?201:200).json(result);
  });
  const receive=multer({storage:multer.memoryStorage(),limits:{fileSize:5*1024*1024,files:5,fields:1}}).array('photos',5);
  app.post('/api/deals/:id/dispute',requireUser,receive,async(req:AuthRequest,res)=>{
    const {reason}=z.strictObject({reason:z.string().trim().min(15).max(5000)}).parse(req.body);
    const id=String(req.params.id);
    const before=dealRow(store,id);
    if(![before.customerId,before.providerId,before.logisticianId].includes(req.user!.id)) throw new HttpError(403,uiMessages['ui.orderAccessDenied']);
    const files=(req.files??[]) as Express.Multer.File[];
    const prepared=await Promise.all(files.map(async file=>{
      try {
        const decoded=sharp(file.buffer,{limitInputPixels:24000000});
        const metadata=await decoded.metadata();
        if(!['jpeg','png','webp'].includes(metadata.format??'')) throw new Error('format');
        return {name:`${randomUUID()}.webp`,data:await decoded.resize({width:2000,height:2000,fit:'inside',withoutEnlargement:true}).webp({quality:85}).toBuffer()};
      }catch{throw new HttpError(400,uiMessages['ui.attachSupportedImage']);}
    }));
    const incidentId=randomUUID();
    const saved:string[]=[];
    try {
      store.transaction(()=>{
        const row=dealRow(store,id);
        if(!['CREATED','ACCEPTED','IN_PROGRESS','DELIVERED','COMPLETED'].includes(row.dealStatus) || store.get('SELECT 1 FROM incidents WHERE orderId=?',id))
          throw new HttpError(409,uiMessages['ui.orderDisputeUnavailable']);
        for(const file of prepared){writeFileSync(resolve(uploadDir,file.name),file.data,{flag:'wx'});saved.push(file.name);}
        const urls=prepared.map((_,index)=>`/api/deals/${id}/dispute/photos/${index}`);
        store.run(`INSERT INTO incidents (id,orderId,description,evidence,previousStatus,status,resolution,decision,refundAmount,createdAt,initiatorId,photoUrls)
          VALUES (?,?,?,?,?,'open','','',0,?,?,?)`,incidentId,id,reason,prepared[0]?.name??'',row.status,now(),req.user!.id,JSON.stringify(urls));
        prepared.forEach((file,index)=>store.run('INSERT INTO dispute_photos VALUES (?,?,?)',incidentId,index,file.name));
        store.run("UPDATE orders SET status='disputed',dealStatus='DISPUTED',updatedAt=? WHERE id=?",now(),id);
        store.event(id,'disputed',reason);
        const reviewers=store.all<{userId:string}>("SELECT DISTINCT userId FROM user_system_roles WHERE role IN ('admin','arbiter')").map(u=>u.userId);
        for(const userId of new Set([row.customerId,row.providerId,...reviewers])) store.notify(userId,`${row.title}: ${uiMessages['ui.disputeOpened']}`,`/orders/${id}`);
      });
    }catch(error){for(const name of saved)rmSync(resolve(uploadDir,name),{force:true});throw error;}
    res.status(201).json({id:incidentId,guidance:uiMessages['ui.disputeGuidance']});
  });
  app.get('/api/deals/:id/dispute/photos/:position',requireUser,(req:AuthRequest,res)=>{
    const id=String(req.params.id);readDeal(store,id,req.user!);
    const position=z.coerce.number().int().min(0).max(4).parse(req.params.position);
    const photo=store.get<{fileName:string}>('SELECT p.fileName FROM dispute_photos p JOIN incidents i ON i.id=p.incidentId WHERE i.orderId=? AND p.position=?',id,position);
    if(!photo)throw new HttpError(404,uiMessages['ui.photoNotFound']);
    res.set('Cache-Control','private, no-store').sendFile(resolve(uploadDir,photo.fileName));
  });
}
