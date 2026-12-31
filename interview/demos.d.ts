export interface Openable {id:string; projectId:string; title:string; source:string; url:string; en:string; fr:string}
export const openable: Openable[];
type Turn = {role:string, content:string};
export function wantsDemo(text:string, previous?:string): boolean;
export function onlyWantsDemo(text:string, previous?:string): boolean;
export function namedDemo(text:string): Openable | undefined;
export function mentionsTrying(text:string): boolean;
export function offered(turns:Turn[]): Set<string>;
export function demoReply(question:string, turns?:Turn[], french?:boolean): {demos:string[], language:"en"|"fr", content:string};
