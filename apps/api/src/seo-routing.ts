export type GenerationChannel='dot'|'api';
export function channelAllowed(source:string,quotaMode:string,channel:GenerationChannel,apiReady:boolean,dotReady:boolean,now=Date.now()){
 if(source==='dot_mcp')return channel==='dot'&&dotReady;
 if(source==='api')return channel==='api'&&apiReady;
 if(source!=='hybrid')return false;
 if(quotaMode==='per_channel')return channel==='api'?apiReady:dotReady;
 if(!apiReady)return channel==='dot'&&dotReady;
 if(!dotReady)return channel==='api';
 const turn=Math.floor((now+7*3600000)/86400000)%2===0?'dot':'api';
 return channel===turn;
}
export function quotaScope(source:string,mode:string,channel:GenerationChannel){return source==='hybrid'&&mode==='per_channel'?channel:null;}
