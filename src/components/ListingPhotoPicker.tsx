import {useEffect,useRef,useState} from 'react';
import {ImagePlus,Star,Trash2} from 'lucide-react';
import {maxListingPhotos} from '../../shared/listing-edit';
import {categoryIllustration} from '../../shared/category-art';
import {useUiText} from '../lib';
import {FormError} from './ui';

function Preview({file}:{file:File}){
  const [url,setUrl]=useState('');
  useEffect(()=>{const url=URL.createObjectURL(file);setUrl(url);return ()=>URL.revokeObjectURL(url);},[file]);
  return url?<img src={url} alt=""/>:null;
}
export function ListingPhotoPicker({files,onChange,category,disabled}:{files:File[];onChange:(files:File[])=>void;category:string;disabled:boolean}){
  const tr=useUiText(),input=useRef<HTMLInputElement>(null);
  const [error,setError]=useState(''),[dragging,setDragging]=useState(false);
  const add=(next:File[])=>{
    setError('');if(disabled)return;
    if(next.some(file=>!['image/jpeg','image/png','image/webp'].includes(file.type))){setError(tr('ui.useJpegPngOrWebpPhotos'));return;}
    if(files.length+next.length>maxListingPhotos){setError(tr('ui.maxListingPhotosHint',String(maxListingPhotos)));return;}
    onChange([...files,...next]);
  };
  return <section className={`publication-media${dragging?' is-dragging':''}`} aria-label={tr('ui.photos')}
    onDragOver={event=>{event.preventDefault();if(!disabled)setDragging(true);}} onDragLeave={event=>{if(!(event.relatedTarget instanceof Node) || !event.currentTarget.contains(event.relatedTarget))setDragging(false);}}
    onDrop={event=>{event.preventDefault();setDragging(false);add(Array.from(event.dataTransfer.files));}}>
    <header><span className="section-kicker">{tr('ui.firstImpression')}</span><h3>{tr('ui.photos')}<small>{files.length}/{maxListingPhotos}</small></h3></header>
    {!files.length && <div className="publication-art"><img src={categoryIllustration(category)} alt=""/><span>{tr('ui.categoryIllustration')}</span></div>}
    <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" multiple hidden disabled={disabled}
      aria-label={tr('ui.addListingPhotos')} onChange={event=>{add(Array.from(event.target.files??[]));event.target.value='';}}/>
    {!!files.length && <ol className="publication-photo-grid">{files.map((file,index)=><li key={`${file.name}-${file.lastModified}-${index}`} className={index===0?'is-cover':''}>
      <Preview file={file}/>{index===0 && <span className="photo-cover-label">{tr('ui.coverPhoto')}</span>}
      <div className="publication-photo-tools">
        {index>0 && <button type="button" disabled={disabled} aria-label={tr('ui.useAsCoverPhoto',index+1)} onClick={()=>onChange([file,...files.filter((_,i)=>i!==index)])}><Star size={15}/></button>}
        <button type="button" disabled={disabled} aria-label={tr('ui.removeListingPhoto',index+1)} onClick={()=>onChange(files.filter((_,i)=>i!==index))}><Trash2 size={15}/></button>
      </div>
    </li>)}</ol>}
    <button type="button" className="publication-upload" disabled={disabled || files.length>=maxListingPhotos} onClick={()=>input.current?.click()}><ImagePlus size={22} strokeWidth={1.4}/><span><strong>{tr(files.length?'ui.addMorePhotos':'ui.addListingPhotos')}</strong><small>JPEG, PNG, WebP · {tr('ui.photoUploadHint')}</small></span></button>
    <p className="publication-media-note">{tr(files.length?'ui.chooseYourCover':'ui.illustrationWhenNoPhoto')}</p>
    <FormError message={error}/>
  </section>;
}
