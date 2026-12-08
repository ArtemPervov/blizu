import { useEffect } from 'react';
import { useQueryClient } from '@tanstack/react-query';

export function useLiveUpdates(userId?: string) {
  const client=useQueryClient();
  useEffect(()=>{
    if(!userId)return;
    let stream:EventSource|undefined;
    let scheduled:ReturnType<typeof setTimeout>|undefined;
    const refresh=()=>{
      if(document.visibilityState==='hidden' || scheduled)return;
      scheduled=setTimeout(()=>{
        scheduled=undefined;
        for(const key of ['conversations','conversation','notifications','order','dashboard'])
          void client.invalidateQueries({queryKey:[key]});
      },80);
    };
    const open=()=>{
      stream?.close();stream=undefined;
      if(document.visibilityState==='hidden')return;
      refresh();
      if(typeof EventSource==='undefined')return;
      stream=new EventSource('/api/events');
      stream.addEventListener('ready',refresh);
      stream.addEventListener('change',refresh);
    };
    open();
    document.addEventListener('visibilitychange',open);
    window.addEventListener('online',open);
    // Also catches updates from another API process and supports WebViews without SSE.
    const fallback=setInterval(refresh,10000);
    return ()=>{stream?.close();clearInterval(fallback);if(scheduled)clearTimeout(scheduled);
      document.removeEventListener('visibilitychange',open);window.removeEventListener('online',open);};
  },[userId,client]);
}
