import {appendFileSync} from 'node:fs';
export function log(event,summary,fields={}){
 appendFileSync('docs/agent/events.jsonl',JSON.stringify({v:1,at:new Date().toISOString(),scope:'booking',event,summary,...fields})+'\n')
}
if(process.argv[1]?.endsWith('/log.mjs'))log(process.argv[2],process.argv[3])
