import {useMutation,useQueryClient} from '@tanstack/react-query';
import {useNavigate} from 'react-router-dom';
import {Trash2} from 'lucide-react';
import type {Listing} from '../../shared/types';
import {api,useToast,useUiText} from '../lib';
import {FormError,Modal} from './ui';

export function ListingDeletion({listing,onClose}:{listing:Listing;onClose:()=>void}){
  const tr=useUiText(),client=useQueryClient(),navigate=useNavigate(),toast=useToast();
  const remove=useMutation({mutationFn:()=>api(`/listings/${listing.id}`,{method:'DELETE'}),onSuccess:()=>{
    for(const key of ['listings','listing','dashboard','favorites','provider','meta'])void client.invalidateQueries({queryKey:[key]});
    onClose();navigate('/dashboard?tab=listings');toast(tr('ui.listingDeleted'),'success');
  }});
  return <Modal title={tr('ui.deleteListingConfirm')} className="listing-delete-modal" onClose={()=>{if(!remove.isPending)onClose();}}>
    <div className="deletion-symbol"><Trash2 size={26} strokeWidth={1.4}/></div>
    <p className="deletion-title">{listing.title}</p><p className="muted">{tr('ui.deleteListingExplanation')}</p>
    <FormError message={remove.error?.message}/>
    <div className="deletion-actions"><button className="button secondary" disabled={remove.isPending} onClick={onClose}>{tr('ui.cancel')}</button>
      <button className="button danger" disabled={remove.isPending} onClick={()=>remove.mutate()}><Trash2 size={16}/>{tr('ui.deleteListing')}</button></div>
  </Modal>;
}
